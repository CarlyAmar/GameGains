"""
Solana smart contract integration for GameGains blackjack.
Handles game creation, resolution, and server authentication.
"""
import json
import time
import logging
import os
from typing import Optional, Tuple, Dict, Any
from dataclasses import dataclass
from solana.rpc.api import Client
from solana.rpc.types import TxOpts
from solders.transaction import Transaction
from solders.pubkey import Pubkey
from solders.keypair import Keypair
from solders.system_program import transfer, TransferParams
from solders.instruction import Instruction, AccountMeta
from solders.sysvar import INSTRUCTIONS
from solders.message import Message
from .server_auth import ServerAuth
from .anchor_client import get_anchor_client


logger = logging.getLogger(__name__)


@dataclass
class GameSession:
    """Represents a game session on the smart contract"""
    game_id: str
    player: str
    bet_amount: int  # lamports
    max_payout_multiplier: int
    status: str
    created_at: int


class SolanaGameContract:
    """
    Interface to GameGains smart contract for blackjack games.
    Handles game creation, resolution, and server authentication.
    """
    
    # Contract program ID (from your anchor deploy)
    PROGRAM_ID = "3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1"
    
    def __init__(self, rpc_url: str = "https://api.devnet.solana.com"):
        self.connection = Client(rpc_url)
        self.program_id = Pubkey.from_string(self.PROGRAM_ID)
        self.server_auth = ServerAuth()  # Load server keypair from env
        self.treasury_pubkey = self._get_treasury_pubkey()
        
        # Convert server auth signing key to solders keypair for transaction signing
        self.server_keypair = self._create_server_keypair()
        
        # Derive PDAs
        self.game_state_pda = self._derive_game_state_pda()
        
        logger.info(f"🎮 Solana contract initialized")
        logger.info(f"🎮 Program ID: {self.PROGRAM_ID}")
        logger.info(f"🎮 Server pubkey: {self.server_auth.public_key}")
        logger.info(f"🎮 Game state PDA: {self.game_state_pda}")
    
    def _create_server_keypair(self) -> Keypair:
        """Convert server auth signing key to solders keypair for transaction signing"""
        # Get the private key bytes from nacl SigningKey (32 bytes)
        private_key_bytes = bytes(self.server_auth.signing_key.encode())
        
        # Get the public key bytes from nacl VerifyKey (32 bytes)
        public_key_bytes = bytes(self.server_auth.signing_key.verify_key.encode())
        
        # Solders keypair expects 64 bytes: private_key + public_key
        full_keypair_bytes = private_key_bytes + public_key_bytes
        
        # Create solders keypair from the combined bytes
        return Keypair.from_bytes(full_keypair_bytes)
    
    def _derive_game_state_pda(self) -> Pubkey:
        """Derive the game state PDA"""
        seeds = [b"game_state"]
        pda, _ = Pubkey.find_program_address(seeds, self.program_id)
        return pda
    
    def _derive_game_session_pda(self, game_id: str) -> Pubkey:
        """Derive the game session PDA for a specific game"""
        seeds = [b"game_session", game_id.encode('utf-8')]
        pda, _ = Pubkey.find_program_address(seeds, self.program_id)
        return pda
    
    def _get_treasury_pubkey(self) -> Pubkey:
        """Get the treasury wallet pubkey"""
        treasury_address = os.getenv('GAMEGAINS_TREASURY_WALLET')
        if not treasury_address:
            raise ValueError("GAMEGAINS_TREASURY_WALLET environment variable not set")
        return Pubkey.from_string(treasury_address)
    
    def create_game(
        self,
        player_pubkey: Pubkey,
        player_keypair: Keypair,
        game_id: str,
        bet_amount_sol: float,
        game_type: str = "Blackjack",
        max_payout_multiplier: int = 250  # 2.5x for blackjack
    ) -> Tuple[bool, Optional[str], Optional[Dict]]:
        """
        Create a new game session on the smart contract.
        
        Args:
            player_pubkey: Player's public key
            player_keypair: Player's keypair for signing
            game_id: Unique game identifier
            bet_amount_sol: Bet amount in SOL
            game_type: Type of game (Blackjack, Dice, etc.)
            max_payout_multiplier: Maximum payout multiplier (e.g., 250 = 2.5x)
        
        Returns:
            (success: bool, error: Optional[str], game_data: Optional[Dict])
        """
        try:
            bet_lamports = int(bet_amount_sol * 1_000_000_000)
            
            # Derive game session PDA
            game_session_pda = self._derive_game_session_pda(game_id)
            
            logger.info(f"🎮 Creating contract game: {game_id}")
            logger.info(f"🎮 Player: {player_pubkey}")
            logger.info(f"🎮 Bet: {bet_amount_sol} SOL ({bet_lamports} lamports)")
            logger.info(f"🎮 Game session PDA: {game_session_pda}")
            
            # Build create_game instruction using Anchor client
            anchor_client = get_anchor_client()
            create_game_ix = anchor_client.create_game_instruction(
                player=player_pubkey,
                game_id=game_id,
                bet_amount=bet_lamports,
                game_type=game_type,
                max_payout_multiplier=max_payout_multiplier
            )
            
            # Get recent blockhash
            recent_blockhash = self.connection.get_latest_blockhash().value.blockhash
            
            # Create transaction with proper constructor
            
            message = Message.new_with_blockhash(
                [create_game_ix], 
                player_pubkey, 
                recent_blockhash
            )
            
            transaction = Transaction.new_unsigned(message)
            
            # Sign transaction
            transaction.sign([player_keypair], recent_blockhash)
            
            result = self.connection.send_transaction(
                transaction,
                opts=TxOpts(skip_preflight=False, preflight_commitment="confirmed")
            )
            
            if result.value:
                # Wait for confirmation
                self.connection.confirm_transaction(result.value)
                
                logger.info(f"✅ Game created on contract: {game_id}")
                logger.info(f"✅ Transaction: {result.value}")
                
                return True, None, {
                    "game_id": game_id,
                    "transaction": str(result.value),
                    "game_session_pda": str(game_session_pda),
                    "bet_amount": bet_lamports,
                    "max_payout_multiplier": max_payout_multiplier
                }
            else:
                return False, "Transaction failed", None
                
        except Exception as e:
            logger.error(f"❌ Failed to create contract game: {e}")
            return False, str(e), None
    
    def resolve_game(
        self,
        game_id: str,
        player_pubkey: Pubkey,
        player_won: bool,
        payout_multiplier: int = 200,  # 2.0x for regular win, 250 for blackjack
    ) -> Tuple[bool, Optional[str], Optional[Dict]]:
        """
        Resolve a game session on the smart contract with server authentication.
        
        Args:
            game_id: Game identifier
            player_pubkey: Player's public key  
            player_won: Whether player won the game
            payout_multiplier: Actual payout multiplier (e.g., 200 = 2.0x)
        
        Returns:
            (success: bool, error: Optional[str], resolution_data: Optional[Dict])
        """
        try:
            # Ensure player account exists before resolving
            logger.info(f"🔍 Checking if player account exists: {player_pubkey}")
            account_success, account_error = self.ensure_account_exists(player_pubkey)
            if not account_success:
                logger.error(f"❌ Failed to ensure player account exists: {account_error}")
                return False, f"Failed to create player account: {account_error}", None
                
            # Ensure treasury account exists as well
            logger.info(f"🔍 Checking if treasury account exists: {self.treasury_pubkey}")
            treasury_success, treasury_error = self.ensure_account_exists(self.treasury_pubkey)
            if not treasury_success:
                logger.error(f"❌ Failed to ensure treasury account exists: {treasury_error}")
                return False, f"Failed to create treasury account: {treasury_error}", None
            
            # Generate server signature
            signature_bytes, nonce, timestamp = self.server_auth.create_resolve_game_signature(
                game_id=game_id,
                player_won=player_won,
                payout_multiplier=payout_multiplier
            )
            
            logger.info(f"🎮 Resolving contract game: {game_id}")
            logger.info(f"🎮 Player won: {player_won}")
            logger.info(f"🎮 Payout multiplier: {payout_multiplier}")
            logger.info(f"🎮 Server signature nonce: {nonce}")
            
            # Check game session account balance (this should contain the bet money)
            game_session_pda = self._derive_game_session_pda(game_id)
            logger.info(f"🎮 Game session PDA: {game_session_pda}")
            try:
                session_balance = self.connection.get_balance(game_session_pda).value
                logger.info(f"💰 Game session balance: {session_balance} lamports ({session_balance/1_000_000_000:.4f} SOL)")
                
                if player_won:
                    # Calculate expected payout (bet * multiplier / 100)
                    bet_amount = 100_000_000  # 0.1 SOL bet
                    expected_payout = (bet_amount * payout_multiplier) // 100
                    logger.info(f"💰 Expected payout: {expected_payout} lamports ({expected_payout/1_000_000_000:.4f} SOL)")
                    
                    if session_balance < expected_payout:
                        logger.error(f"❌ INSUFFICIENT FUNDS: Game session has {session_balance} but needs {expected_payout} for payout!")
                        logger.error(f"❌ This explains the AccountNotFound error - trying to debit more than available")
                    else:
                        logger.info(f"✅ Game session has sufficient funds for payout")
            except Exception as balance_error:
                logger.error(f"❌ Failed to check game session balance: {balance_error}")
                logger.error(f"❌ Game session account might not exist!")
            
            # Create the message that was signed (for ed25519 verification)
            signed_message = f"resolve_game:{game_id}:{player_won}:{payout_multiplier}:{nonce}:{timestamp}"
            
            # Build resolve_game instruction using Anchor client
            anchor_client = get_anchor_client()
            resolve_game_ix = anchor_client.resolve_game_instruction(
                game_id=game_id,
                player=player_pubkey,
                player_won=player_won,
                payout_multiplier=payout_multiplier,
                nonce=int(nonce),
                timestamp=int(timestamp),
                signature=signature_bytes,
                server_pubkey=self.server_auth.public_key,
                treasury=self.treasury_pubkey
            )
            
            # Get recent blockhash
            recent_blockhash = self.connection.get_latest_blockhash().value.blockhash
            
            # Create ed25519 verification instruction (required by contract)
            ed25519_ix = self._create_ed25519_verification_instruction(
                signed_message.encode(), signature_bytes, self.server_auth.public_key_bytes
            )
            
            # Create transaction with ed25519 verification instruction FIRST
            
            message = Message.new_with_blockhash(
                [ed25519_ix, resolve_game_ix],  # ed25519 verification must come first
                self.server_keypair.pubkey(), 
                recent_blockhash
            )
            
            transaction = Transaction.new_unsigned(message)
            
            # Sign with server keypair (for paying transaction fees)
            transaction.sign([self.server_keypair], recent_blockhash)
            
            result = self.connection.send_transaction(
                transaction,
                opts=TxOpts(skip_preflight=False, preflight_commitment="confirmed")
            )
            
            if result.value:
                # Wait for confirmation
                self.connection.confirm_transaction(result.value)
                
                logger.info(f"✅ Game resolved on contract: {game_id}")
                logger.info(f"✅ Transaction: {result.value}")
                
                return True, None, {
                    "game_id": game_id,
                    "transaction": str(result.value),
                    "player_won": player_won,
                    "payout_multiplier": payout_multiplier,
                    "nonce": int(nonce),
                    "timestamp": int(timestamp)
                }
            else:
                return False, "Resolution transaction failed", None
                
        except Exception as e:
            logger.error(f"❌ Failed to resolve contract game: {e}")
            return False, str(e), None
    
    def get_game_session(self, game_id: str) -> Optional[GameSession]:
        """Fetch game session data from the contract"""
        try:
            game_session_pda = self._derive_game_session_pda(game_id)
            
            account_info = self.connection.get_account_info(game_session_pda)
            if not account_info.value:
                return None
            
            # Parse account data (this would need proper borsh deserialization)
            # For now, just return a placeholder
            return GameSession(
                game_id=game_id,
                player="placeholder",
                bet_amount=0,
                max_payout_multiplier=250,
                status="Active",
                created_at=int(time.time())
            )
            
        except Exception as e:
            logger.error(f"Failed to fetch game session {game_id}: {e}")
            return None
    
    # Manual instruction building methods removed - now using proper Anchor client
    
    def initialize_contract(
        self,
        authority_keypair: Keypair
    ) -> Tuple[bool, Optional[str], Optional[Dict]]:
        """
        Initialize the smart contract with authority and treasury.
        
        Args:
            authority_keypair: Authority keypair for signing
        
        Returns:
            (success: bool, error: Optional[str], init_data: Optional[Dict])
        """
        try:
            logger.info(f"🎮 Initializing contract with authority: {authority_keypair.pubkey()}")
            logger.info(f"🎮 Treasury: {self.treasury_pubkey}")
            
            # Build initialize instruction using Anchor client
            anchor_client = get_anchor_client()
            initialize_ix = anchor_client.initialize_instruction(
                authority=authority_keypair.pubkey(),
                treasury=self.treasury_pubkey
            )
            
            # Get recent blockhash
            recent_blockhash = self.connection.get_latest_blockhash().value.blockhash
            
            # Create transaction with proper constructor
            
            message = Message.new_with_blockhash(
                [initialize_ix], 
                authority_keypair.pubkey(), 
                recent_blockhash
            )
            
            transaction = Transaction.new_unsigned(message)
            
            # Sign transaction
            transaction.sign([authority_keypair], recent_blockhash)
            
            result = self.connection.send_transaction(
                transaction,
                opts=TxOpts(skip_preflight=False, preflight_commitment="confirmed")
            )
            
            if result.value:
                # Wait for confirmation
                self.connection.confirm_transaction(result.value)
                
                logger.info(f"✅ Contract initialized")
                logger.info(f"✅ Transaction: {result.value}")
                
                return True, None, {
                    "transaction": str(result.value),
                    "authority": str(authority_keypair.pubkey()),
                    "treasury": str(self.treasury_pubkey),
                    "game_state_pda": str(self.game_state_pda)
                }
            else:
                return False, "Initialize transaction failed", None
                
        except Exception as e:
            logger.error(f"❌ Failed to initialize contract: {e}")
            return False, str(e), None

    def register_server(
        self,
        authority_keypair: Keypair,
        server_pubkey: Pubkey
    ) -> Tuple[bool, Optional[str], Optional[Dict]]:
        """
        Register a server to be authorized for game resolution.
        
        Args:
            authority_keypair: Authority keypair for signing
            server_pubkey: Server public key to register
        
        Returns:
            (success: bool, error: Optional[str], registration_data: Optional[Dict])
        """
        try:
            logger.info(f"🔐 Registering server: {server_pubkey}")
            logger.info(f"🔐 Authority: {authority_keypair.pubkey()}")
            
            # Build register_server instruction using Anchor client
            anchor_client = get_anchor_client()
            register_server_ix = anchor_client.register_server_instruction(
                authority=authority_keypair.pubkey(),
                server_pubkey=server_pubkey
            )
            
            # Get recent blockhash
            recent_blockhash = self.connection.get_latest_blockhash().value.blockhash
            
            # Create transaction with proper constructor
            
            message = Message.new_with_blockhash(
                [register_server_ix], 
                authority_keypair.pubkey(), 
                recent_blockhash
            )
            
            transaction = Transaction.new_unsigned(message)
            
            # Sign transaction
            transaction.sign([authority_keypair], recent_blockhash)
            
            result = self.connection.send_transaction(
                transaction,
                opts=TxOpts(skip_preflight=False, preflight_commitment="confirmed")
            )
            
            if result.value:
                # Wait for confirmation
                self.connection.confirm_transaction(result.value)
                
                logger.info(f"✅ Server registered successfully: {server_pubkey}")
                logger.info(f"✅ Transaction: {result.value}")
                
                return True, None, {
                    "transaction": str(result.value),
                    "server_pubkey": str(server_pubkey),
                    "authority": str(authority_keypair.pubkey())
                }
            else:
                return False, "Register server transaction failed", None
                
        except Exception as e:
            logger.error(f"❌ Failed to register server: {e}")
            return False, str(e), None

    def _create_ed25519_verification_instruction(
        self, 
        message: bytes, 
        signature: bytes, 
        pubkey: bytes
    ) -> Instruction:
        """
        Create ed25519 verification instruction required by the smart contract.
        
        The smart contract expects an ed25519 verification instruction to precede
        the resolve_game instruction to validate the server signature.
        """
        
        # Build ed25519 instruction data
        # Format: num_signatures (u8) + signature_offset (u16) + signature_instruction_index (u16) +
        #         public_key_offset (u16) + public_key_instruction_index (u16) + message_data_offset (u16) +
        #         message_data_size (u16) + message_instruction_index (u16) + signature + pubkey + message
        
        instruction_data = bytearray()
        
        # Number of signatures to verify (1)
        instruction_data.extend([1])
        
        # Signature offset (starts at byte 16)
        instruction_data.extend([16, 0])  # u16 little endian
        
        # Signature instruction index (0 = this instruction)  
        instruction_data.extend([0, 0])  # u16 little endian
        
        # Public key offset (starts after signature: 16 + 64 = 80)
        instruction_data.extend([80, 0])  # u16 little endian
        
        # Public key instruction index (0 = this instruction)
        instruction_data.extend([0, 0])  # u16 little endian
        
        # Message data offset (starts after pubkey: 80 + 32 = 112)
        instruction_data.extend([112, 0])  # u16 little endian
        
        # Message data size 
        message_len = len(message)
        instruction_data.extend([message_len & 0xFF, (message_len >> 8) & 0xFF])  # u16 little endian
        
        # Message instruction index (0 = this instruction)
        instruction_data.extend([0, 0])  # u16 little endian
        
        # Add signature (64 bytes)
        instruction_data.extend(signature)
        
        # Add public key (32 bytes)  
        instruction_data.extend(pubkey)
        
        # Add message
        instruction_data.extend(message)
        
        # Create instruction
        ED25519_PROGRAM_ID = Pubkey.from_string("Ed25519SigVerify111111111111111111111111111")
        
        return Instruction(
            program_id=ED25519_PROGRAM_ID,
            accounts=[],  # Ed25519 program doesn't need accounts
            data=bytes(instruction_data)
        )

    def get_contract_balance(self) -> float:
        """Get the contract's SOL balance"""
        try:
            balance_lamports = self.connection.get_balance(self.program_id).value
            return balance_lamports / 1_000_000_000
        except Exception as e:
            logger.error(f"Failed to get contract balance: {e}")
            return 0.0
    
    def ensure_account_exists(self, account_pubkey: Pubkey) -> Tuple[bool, Optional[str]]:
        """
        Ensure an account exists and is rent-exempt.
        If the account doesn't exist, create it with minimum rent-exempt balance.
        
        Returns:
            (success: bool, error: Optional[str])
        """
        try:
            # Check if account already exists
            account_info = self.connection.get_account_info(account_pubkey)
            if account_info.value is not None:
                # Account exists
                return True, None
            
            # Account doesn't exist - need to create it
            logger.info(f"🔧 Creating account for player: {account_pubkey}")
            
            # Get minimum rent-exempt balance for a basic account
            rent_exempt_balance = self.connection.get_minimum_balance_for_rent_exemption(0).value
            
            # Create transfer instruction to fund the account
            transfer_ix = transfer(
                TransferParams(
                    from_pubkey=self.server_keypair.pubkey(),
                    to_pubkey=account_pubkey, 
                    lamports=rent_exempt_balance
                )
            )
            
            # Get recent blockhash
            recent_blockhash = self.connection.get_latest_blockhash().value.blockhash
            
            # Create transaction
            message = Message.new_with_blockhash(
                [transfer_ix], 
                self.server_keypair.pubkey(), 
                recent_blockhash
            )
            
            transaction = Transaction.new_unsigned(message)
            
            # Sign with server keypair
            transaction.sign([self.server_keypair], recent_blockhash)
            
            # Send transaction
            result = self.connection.send_transaction(
                transaction,
                opts=TxOpts(skip_preflight=False, preflight_commitment="confirmed")
            )
            
            if result.value:
                # Wait for confirmation
                self.connection.confirm_transaction(result.value)
                logger.info(f"✅ Created account for player: {account_pubkey}")
                logger.info(f"✅ Transaction: {result.value}")
                return True, None
            else:
                return False, "Failed to create account"
                
        except Exception as e:
            logger.error(f"❌ Failed to ensure account exists: {e}")
            return False, str(e)


# Singleton instance for global use
_contract_instance: Optional[SolanaGameContract] = None

def get_contract() -> SolanaGameContract:
    """Get or create the global contract instance"""
    global _contract_instance
    if _contract_instance is None:
        _contract_instance = SolanaGameContract()
    return _contract_instance