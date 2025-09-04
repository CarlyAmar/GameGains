"""
Solana smart contract integration for GameGains blackjack.
Handles game creation, resolution, and server authentication.
"""
import json
import time
import logging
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
        import os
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
            
            # Create transaction
            transaction = Transaction()
            
            transaction.add(create_game_ix)
            
            # Sign and send transaction
            transaction.sign([player_keypair])
            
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
            
            # Create transaction (ed25519 verification is handled by contract)
            transaction = Transaction()
            
            transaction.add(resolve_game_ix)
            
            # Sign with server keypair (for paying transaction fees)
            transaction.sign([self.server_keypair])
            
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
    
    def get_contract_balance(self) -> float:
        """Get the contract's SOL balance"""
        try:
            balance_lamports = self.connection.get_balance(self.program_id).value
            return balance_lamports / 1_000_000_000
        except Exception as e:
            logger.error(f"Failed to get contract balance: {e}")
            return 0.0


# Singleton instance for global use
_contract_instance: Optional[SolanaGameContract] = None

def get_contract() -> SolanaGameContract:
    """Get or create the global contract instance"""
    global _contract_instance
    if _contract_instance is None:
        _contract_instance = SolanaGameContract()
    return _contract_instance