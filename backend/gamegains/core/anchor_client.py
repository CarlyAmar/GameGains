"""
Anchor client for GameGains smart contract.
Provides proper IDL-based instruction building and serialization.
"""
import json
import os
from typing import Dict, Any, List, Tuple
import logging
from dataclasses import dataclass
import struct
from solders.pubkey import Pubkey
from solders.keypair import Keypair
from solders.instruction import Instruction, AccountMeta
from solders.sysvar import INSTRUCTIONS
import hashlib
from .server_auth import ServerAuth

logger = logging.getLogger(__name__)

@dataclass
class CreateGameArgs:
    game_id: str
    bet_amount: int  # u64 in lamports
    game_type: int   # GameType enum as u8 
    max_payout_multiplier: int  # u64

@dataclass  
class ResolveGameArgs:
    game_id: str
    player_won: bool
    payout_multiplier: int  # u64
    nonce: int  # u64
    timestamp: int  # i64
    signature: bytes  # [u8; 64]
    server_pubkey: bytes  # Pubkey as 32 bytes

class GameGainsAnchorClient:
    """
    Anchor client for GameGains smart contract using proper IDL serialization.
    """
    
    def __init__(self):
        self.program_id = Pubkey.from_string("3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1")
        self.idl = self._load_idl()

        # Initialize server authentication and keypair
        self.server_auth = ServerAuth()
        self.server_keypair = self._create_server_keypair()

        # Extract discriminators from IDL
        self._discriminators = {}
        for instruction in self.idl['instructions']:
            name = instruction['name']
            discriminator = bytes(instruction['discriminator'])
            self._discriminators[name] = discriminator
            
        logger.info(f"🎮 Anchor client initialized with {len(self._discriminators)} instructions")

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

    def _load_idl(self) -> Dict[str, Any]:
        """Load the IDL file"""
        idl_path = os.path.join(os.path.dirname(__file__), 'gamegains_contracts_idl.json')
        with open(idl_path, 'r') as f:
            return json.load(f)
    
    def create_game_instruction(
        self,
        player: Pubkey,
        server: Pubkey,
        game_id: str,
        bet_amount: int,
        game_type: str = "Blackjack",
        max_payout_multiplier: int = 250
    ) -> Instruction:
        """
        Create a create_game instruction with proper Anchor serialization.
        
        Args:
            player: Player's public key
            game_id: Unique game identifier  
            bet_amount: Bet amount in lamports
            game_type: Game type string
            max_payout_multiplier: Maximum payout multiplier (e.g., 250 = 2.5x)
        
        Returns:
            Properly formatted Anchor instruction
        """
        # Convert game type to enum value
        game_type_mapping = {
            "Blackjack": 0,
            "Dice": 1,
            "Mines": 2,
            "Crash": 3,
            "Plinko": 4,
            "HiLo": 5,
            "Roulette": 6,
            "Limbo": 7
        }
        
        game_type_value = game_type_mapping.get(game_type, 0)
        
        # Build instruction args
        args = CreateGameArgs(
            game_id=game_id,
            bet_amount=bet_amount,
            game_type=game_type_value,
            max_payout_multiplier=max_payout_multiplier
        )
        
        # Serialize instruction data using borsh
        instruction_data = self._serialize_create_game_args(args)
        
        # Build account metas from IDL
        accounts = self._build_create_game_accounts(player, server, game_id)
        
        return Instruction(
            program_id=self.program_id,
            accounts=accounts,
            data=instruction_data
        )
    
    def resolve_game_instruction(
        self,
        game_id: str,
        player: Pubkey,
        player_won: bool,
        payout_multiplier: int,
        nonce: int,
        timestamp: int,
        signature: bytes,
        server_pubkey: Pubkey,
        treasury: Pubkey
    ) -> Instruction:
        """
        Create a resolve_game instruction with proper Anchor serialization.
        """
        # Build instruction args
        args = ResolveGameArgs(
            game_id=game_id,
            player_won=player_won,
            payout_multiplier=payout_multiplier,
            nonce=nonce,
            timestamp=timestamp,
            signature=signature,
            server_pubkey=bytes(server_pubkey)
        )
        
        # Serialize instruction data
        instruction_data = self._serialize_resolve_game_args(args)
        
        # Build account metas
        accounts = self._build_resolve_game_accounts(game_id, player, treasury)
        
        return Instruction(
            program_id=self.program_id,
            accounts=accounts,
            data=instruction_data
        )
    
    def _serialize_create_game_args(self, args: CreateGameArgs) -> bytes:
        """Serialize create_game arguments using manual borsh-compatible encoding"""
        discriminator = self._discriminators['create_game']
        
        # Manual borsh serialization for create_game
        serialized_args = b""
        
        # String: game_id (length as u32 + UTF-8 bytes)
        game_id_bytes = args.game_id.encode('utf-8')
        serialized_args += struct.pack('<I', len(game_id_bytes))  # u32 length
        serialized_args += game_id_bytes
        
        # u64: bet_amount 
        serialized_args += struct.pack('<Q', args.bet_amount)
        
        # Enum: game_type (discriminant as u8)
        serialized_args += struct.pack('<B', args.game_type)
        
        # u64: max_payout_multiplier
        serialized_args += struct.pack('<Q', args.max_payout_multiplier)
        
        # Combine discriminator + serialized args
        return discriminator + serialized_args
    
    def _serialize_resolve_game_args(self, args: ResolveGameArgs) -> bytes:
        """Serialize resolve_game arguments using manual borsh-compatible encoding"""
        discriminator = self._discriminators['resolve_game']
        
        # Manual borsh serialization for resolve_game
        serialized_args = b""
        
        # String: game_id (length as u32 + UTF-8 bytes)
        game_id_bytes = args.game_id.encode('utf-8')
        serialized_args += struct.pack('<I', len(game_id_bytes))  # u32 length
        serialized_args += game_id_bytes
        
        # bool: player_won (u8: 0 = false, 1 = true)
        serialized_args += struct.pack('<B', 1 if args.player_won else 0)
        
        # u64: payout_multiplier
        serialized_args += struct.pack('<Q', args.payout_multiplier)
        
        # u64: nonce
        serialized_args += struct.pack('<Q', args.nonce)
        
        # i64: timestamp
        serialized_args += struct.pack('<q', args.timestamp)
        
        # [u8; 64]: signature (fixed-size array)
        assert len(args.signature) == 64, "Signature must be exactly 64 bytes"
        serialized_args += args.signature
        
        # [u8; 32]: server_pubkey (fixed-size array) 
        assert len(args.server_pubkey) == 32, "Server pubkey must be exactly 32 bytes"
        serialized_args += args.server_pubkey
        
        # Combine discriminator + serialized args
        return discriminator + serialized_args
    
    def _build_create_game_accounts(self, player: Pubkey, server: Pubkey, game_id: str) -> List[AccountMeta]:
        """Build account metas for create_game instruction"""
        # Derive PDAs
        game_state_pda = self._derive_game_state_pda()
        game_session_pda = self._derive_game_session_pda(game_id)
        system_program = Pubkey.from_string("11111111111111111111111111111111")

        return [
            AccountMeta(player, is_signer=True, is_writable=True),
            AccountMeta(server, is_signer=True, is_writable=True),
            AccountMeta(game_state_pda, is_signer=False, is_writable=False),
            AccountMeta(game_session_pda, is_signer=False, is_writable=True),
            AccountMeta(system_program, is_signer=False, is_writable=False)
        ]
    
    def _build_resolve_game_accounts(
        self, 
        game_id: str, 
        player: Pubkey, 
        treasury: Pubkey
    ) -> List[AccountMeta]:
        """Build account metas for resolve_game instruction"""
        # Derive PDAs
        game_state_pda = self._derive_game_state_pda()
        game_session_pda = self._derive_game_session_pda(game_id)
        system_program = Pubkey.from_string("11111111111111111111111111111111")
        
        return [
            AccountMeta(game_state_pda, is_signer=False, is_writable=True),
            AccountMeta(game_session_pda, is_signer=False, is_writable=True),
            AccountMeta(player, is_signer=False, is_writable=True),
            AccountMeta(treasury, is_signer=False, is_writable=True),
            AccountMeta(INSTRUCTIONS, is_signer=False, is_writable=False),
            AccountMeta(system_program, is_signer=False, is_writable=False)
        ]
    
    def _derive_game_state_pda(self) -> Pubkey:
        """Derive the game state PDA"""
        seeds = [b"game_state"]
        pda, _ = Pubkey.find_program_address(seeds, self.program_id)
        return pda
    
    def _derive_game_session_pda(self, game_id: str) -> Pubkey:
        """Derive game session PDA for a specific game"""
        seeds = [b"game_session", game_id.encode('utf-8')]
        pda, _ = Pubkey.find_program_address(seeds, self.program_id)
        return pda
    
    def initialize_instruction(
        self,
        authority: Pubkey,
        treasury: Pubkey
    ) -> Instruction:
        """
        Create an initialize instruction with proper Anchor serialization.
        
        Args:
            authority: Authority public key (signer)
            treasury: Treasury public key for payouts
        
        Returns:
            Properly formatted Anchor instruction
        """
        # Get discriminator
        discriminator = self._discriminators['initialize']
        
        # Serialize treasury pubkey (32 bytes)
        instruction_data = discriminator + bytes(treasury)
        
        # Build account metas from IDL
        accounts = self._build_initialize_accounts(authority)
        
        return Instruction(
            program_id=self.program_id,
            accounts=accounts,
            data=instruction_data
        )
    
    def _build_initialize_accounts(self, authority: Pubkey) -> List[AccountMeta]:
        """Build account metas for initialize instruction"""
        # Derive PDAs
        game_state_pda = self._derive_game_state_pda()
        system_program = Pubkey.from_string("11111111111111111111111111111111")
        
        return [
            AccountMeta(authority, is_signer=True, is_writable=True),
            AccountMeta(game_state_pda, is_signer=False, is_writable=True),
            AccountMeta(system_program, is_signer=False, is_writable=False)
        ]

    def register_server_instruction(
        self,
        authority: Pubkey,
        server_pubkey: Pubkey
    ) -> Instruction:
        """
        Create a register_server instruction with proper Anchor serialization.
        
        Args:
            authority: Authority public key (signer)
            server_pubkey: Server public key to register
        
        Returns:
            Properly formatted Anchor instruction
        """
        # Get discriminator
        discriminator = self._discriminators['register_server']
        
        # Serialize server pubkey (32 bytes)
        instruction_data = discriminator + bytes(server_pubkey)
        
        # Build account metas
        accounts = self._build_register_server_accounts(authority)
        
        return Instruction(
            program_id=self.program_id,
            accounts=accounts,
            data=instruction_data
        )
    
    def _build_register_server_accounts(self, authority: Pubkey) -> List[AccountMeta]:
        """Build account metas for register_server instruction"""
        # Derive PDAs
        game_state_pda = self._derive_game_state_pda()
        
        return [
            AccountMeta(authority, is_signer=True, is_writable=True),
            AccountMeta(game_state_pda, is_signer=False, is_writable=True)
        ]

    def double_down_instruction(
        self,
        player: Pubkey,
        game_id: str
    ) -> Instruction:
        """
        Create a double_down instruction with proper Anchor serialization.

        Args:
            player: Player's public key (signer)
            game_id: Game identifier

        Returns:
            Properly formatted Anchor instruction
        """
        # Get discriminator
        discriminator = self._discriminators['double_down']

        # Serialize game_id string
        game_id_bytes = game_id.encode('utf-8')
        instruction_data = discriminator + struct.pack('<I', len(game_id_bytes)) + game_id_bytes

        # Build account metas
        accounts = self._build_double_down_accounts(player, game_id)

        return Instruction(
            program_id=self.program_id,
            accounts=accounts,
            data=instruction_data
        )

    def _build_double_down_accounts(self, player: Pubkey, game_id: str) -> List[AccountMeta]:
        """Build account metas for double_down instruction"""
        # Derive PDAs
        game_state_pda = self._derive_game_state_pda()
        game_session_pda = self._derive_game_session_pda(game_id)
        system_program = Pubkey.from_string("11111111111111111111111111111111")

        return [
            AccountMeta(player, is_signer=True, is_writable=True),
            AccountMeta(self.server_keypair.pubkey(), is_signer=True, is_writable=True),
            AccountMeta(game_state_pda, is_signer=False, is_writable=False),
            AccountMeta(game_session_pda, is_signer=False, is_writable=True),
            AccountMeta(system_program, is_signer=False, is_writable=False)
        ]

    def get_discriminator(self, instruction_name: str) -> bytes:
        """Get discriminator for an instruction"""
        return self._discriminators.get(instruction_name, b"")

# Singleton instance
_anchor_client: GameGainsAnchorClient = None

def get_anchor_client() -> GameGainsAnchorClient:
    """Get or create the global anchor client instance"""
    global _anchor_client
    if _anchor_client is None:
        _anchor_client = GameGainsAnchorClient()
    return _anchor_client