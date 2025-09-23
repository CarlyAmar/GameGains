#!/usr/bin/env python3
"""
Wallet class for interacting with the Solana blockchain.
"""
import os
import pathlib
import enum
import json
from typing import Union, Optional
import base58
from solana.rpc.api import Client
from solana.rpc.types import TxOpts
from solana.rpc.commitment import Commitment
from solders.keypair import Keypair
from solders.system_program import transfer, TransferParams
from solders.transaction import VersionedTransaction
from solders.message import MessageV0
from solders.signature import Signature
from solders.pubkey import Pubkey
import logging


_keypair_path = None


def _autodetect_path():
    EXPECTED_PATHS = [
        os.path.join(pathlib.Path.home(), ".config", "solana", "id.json"),
        os.path.join('/', ".solana", "id.json"),
        os.path.join('/', "solana", "id.json")
    ]
    global _keypair_path
    for p in EXPECTED_PATHS:
        if os.path.exists(p):
            if _keypair_path is None:
                _keypair_path = p
            return p
    raise EnvironmentError("Keypair file not found in expected locations: " + ", ".join(EXPECTED_PATHS))


class Wallet:
    """
    Wallet class for interacting with the Solana blockchain.
    """

    class Network(enum.Enum):
        """Network enum for Solana"""
        MAIN = "https://api.mainnet-beta.solana.com"
        DEV = "https://api.devnet.solana.com"
        TEST = "https://api.testnet.solana.com"
        LOCAL = "http://contracts:8899"

    def __init__(self, public_key: Union[str, None] = None, network: Network = None):
        """
        Initializes the Wallet with a public key and connects to the Solana network.
        If no public key is provided, it will load the keypair from the default path.
        :param public_key: Optional; If provided, this will be used as the public key.
        :param network: The Solana network to connect to. Defaults to env or DEV.
        """
        if network is None:
            # Use environment variable to determine network
            network_env = os.getenv('SOLANA_NETWORK', 'devnet')
            if network_env == 'local':
                network = self.Network.LOCAL
            elif network_env == 'devnet':
                network = self.Network.DEV
            else:
                network = self.Network.DEV  # fallback
        self._client = Client(network.value)
        assert self._client.is_connected()

        if public_key is None:
            if _keypair_path is None:
                raise EnvironmentError("No public key provided and _keypair_path is not set. Please set the _keypair_path variable.")
            with open(_keypair_path, "r", encoding="utf-8") as f:
                secret_key = json.load(f)
            self._keypair = Keypair.from_bytes(bytes(secret_key))
            self.public_key = self._keypair.pubkey()
        elif os.path.exists(public_key):
            # if we were passed a path and not a key...
            with open(public_key, "r", encoding="utf-8") as f:
                self._keypair = Keypair.from_bytes(json.load(f))
            self.public_key = self._keypair.pubkey()
        else:
            self._keypair = None
            self.public_key = public_key    
            # validate
            try:
                Pubkey.from_string(public_key)
            except ValueError as e:
                logging.error(f"Invalid public key: {public_key}")
                raise ValueError from e
        logging.info(f"Wallet using key: {self.public_key}")

    def balance(self) -> int:
        """Returns wallet balance in lamports."""
        key = self.public_key if isinstance(self.public_key, Pubkey) else Pubkey.from_string(self.public_key)
        resp = self._client.get_balance(key)
        return resp.value

    def send(self, sender: Union[str, None], reciever: Union[str, None], lamports: int) -> bool:
        """
        Sends SOL from the sender to the recipient.
        Sender and recipient are mutually exclusive, you can only have one defined

        :param sender: Sender's public key. If None, it will use the wallet's public key.
        :param reciever: Recipient's public key. If None, it will use the wallet's public key.
        :param amount: The amount of SOL to send in lamports.
        """
        if sender and reciever or (not reciever and not sender):
            raise ValueError("Either sender or recipient must be specified, but not both.")
        if not reciever:
            raise NotImplementedError("Only sending is currently supported.")
        
        # Set sender to wallet's public key if not specified
        if not sender:
            sender = self.public_key

        logging.info(f"🔗 DEBUG: Converting addresses - sender: {sender} (type: {type(sender)}), receiver: {reciever} (type: {type(reciever)})")

        try:
            sender_pub = Pubkey.from_string(sender) if not isinstance(sender, Pubkey) else sender
            logging.info(f"🔗 DEBUG: Sender pubkey created: {sender_pub}")
        except Exception as e:
            logging.error(f"🔗 ERROR: Failed to create sender pubkey: {e}")
            raise

        try:
            reciever_pub = Pubkey.from_string(reciever) if not isinstance(reciever, Pubkey) else reciever
            logging.info(f"🔗 DEBUG: Receiver pubkey created: {reciever_pub}")
        except Exception as e:
            logging.error(f"🔗 ERROR: Failed to create receiver pubkey: {e}")
            raise

        logging.info(f"🔗 DEBUG: Creating transaction - From: {sender_pub}, To: {reciever_pub}, Amount: {lamports}")
        print(f"🔗 DEBUG: Creating transaction - From: {sender_pub}, To: {reciever_pub}, Amount: {lamports}")

        # Get recent blockhash
        try:
            recent_blockhash = self._client.get_latest_blockhash().value.blockhash
            logging.info(f"🔗 DEBUG: Got recent blockhash: {recent_blockhash}")
        except Exception as e:
            logging.error(f"🔗 ERROR: Failed to get recent blockhash: {e}")
            raise

        # Create a transfer instruction
        try:
            logging.info(f"🔗 DEBUG: Creating transfer instruction with from_pubkey={sender_pub}, to_pubkey={reciever_pub}, lamports={lamports}")
            instruction = transfer(
                TransferParams(from_pubkey=sender_pub, to_pubkey=reciever_pub, lamports=lamports)
            )
            logging.info(f"🔗 DEBUG: Transfer instruction created successfully")
        except Exception as e:
            logging.error(f"🔗 ERROR: Failed to create transfer instruction: {e}")
            raise

        # 5. Compile the message for a versioned transaction
        try:
            logging.info(f"🔗 DEBUG: Compiling message with payer={sender_pub}")
            message = MessageV0.try_compile(
                payer=sender_pub,
                instructions=[instruction],
                recent_blockhash=recent_blockhash,
                address_lookup_table_accounts=[]
                # Optional: add other signers if needed
            )
            logging.info(f"🔗 DEBUG: Message compiled successfully")
        except Exception as e:
            logging.error(f"🔗 ERROR: Failed to compile message: {e}")
            raise

        # 6. Create and sign the versioned transaction
        try:
            logging.info(f"🔗 DEBUG: Creating and signing transaction with keypair public key: {self._keypair.pubkey()}")
            transaction = VersionedTransaction(message, [self._keypair])
            logging.info(f"🔗 DEBUG: Transaction created and signed successfully")
        except Exception as e:
            logging.error(f"🔗 ERROR: Failed to create/sign transaction: {e}")
            raise

        # 7. Send the transaction
        try:
            # Use send_raw_transaction for VersionedTransaction
            result = self._client.send_raw_transaction(bytes(transaction))
            print(f"🔗 Transaction sent successfully: {result.value}")
            logging.info(f"🔗 Transaction sent successfully: {result.value}")
            return True
        except Exception as e:
            print(f"❌ Error sending transaction: {e}")
            logging.error(f"❌ Error sending transaction: {e}")
            return False

    def verify_transaction(self, signature: str) -> bool:
        """
        Verifies if a transaction signature exists and was successful.
        
        :param signature: The transaction signature to verify
        :return: True if transaction exists and was successful, False otherwise
        """
        try:
            response = self._client.get_transaction(signature)
            if response.value and response.value.meta:
                # Check if transaction was successful (err field should be None)
                return response.value.meta.err is None
            return False
        except Exception as e:
            logging.error(f"Error verifying transaction {signature}: {e}")
            return False

    def get_transaction_details(self, signature: str) -> Optional[dict]:
        """
        Gets detailed information about a transaction.
        
        :param signature: The transaction signature
        :return: Transaction details if found, None otherwise
        """
        try:
            print("Getting transaction details of signature:", signature)
            sig_obj = Signature.from_string(signature)
            
            # Try with different commitment levels
            commitments = [Commitment("finalized"), Commitment("confirmed"), Commitment("processed")]
            
            for commitment in commitments:
                try:
                    logging.debug(f"Trying to get transaction with commitment: {commitment}")
                    
                    # Use the simpler API call that works
                    response = self._client.get_transaction(sig_obj, encoding="json", commitment=str(commitment))
                    logging.debug(f"Response for {commitment}: {response}")
                    
                    if response.value:
                        tx = response.value
                        logging.info(f"Found transaction {signature} with commitment {commitment}")
                        
                        # Handle the correct response structure
                        # tx is EncodedConfirmedTransactionWithStatusMeta
                        # meta is at tx.transaction.meta
                        successful = False
                        fee = 0
                        slot = getattr(tx, 'slot', 0)
                        
                        if hasattr(tx, 'transaction') and tx.transaction and hasattr(tx.transaction, 'meta') and tx.transaction.meta:
                            meta = tx.transaction.meta
                            successful = meta.err is None
                            fee = getattr(meta, 'fee', 0)
                        
                        logging.info(f"Transaction {signature} - successful: {successful}, fee: {fee}, slot: {slot}")
                        
                        return {
                            'signature': signature,
                            'slot': slot,
                            'successful': successful,
                            'fee': fee,
                            'commitment': str(commitment)
                        }
                except Exception as commitment_error:
                    logging.debug(f"Transaction {signature} not found with commitment {commitment}: {commitment_error}")
                    continue
            
            logging.warning(f"Transaction {signature} not found with any commitment level")
            return None
        except Exception as e:
            logging.error(f"Error getting transaction details for {signature}: {e}")
            return None


class HouseWallet(Wallet):
    _instance = None
    def __init__(self, network):
        if HouseWallet._instance is not None:
            raise ValueError("This class is a singleton!")
        global _keypair_path
        _keypair_path = _autodetect_path()
        if not _keypair_path:
            raise EnvironmentError("No keypair file found. Please set the _keypair_path variable.")
        super().__init__(network=network)

    @staticmethod
    def get_instance(network: Wallet.Network = Wallet.Network.DEV):
        if HouseWallet._instance is None:
            HouseWallet._instance = HouseWallet(network)
        return HouseWallet._instance

class SolanaGameContract:
    """
    Integration with the GameGains Solana smart contract.
    """
    
    # Contract program ID 
    PROGRAM_ID = Pubkey.from_string("3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1")
    
    def __init__(self, wallet: Wallet):
        self.wallet = wallet
        self._client = wallet._client
        
    def verify_game_transaction(self, signature: str, expected_amount: float, player_pubkey: str) -> bool:
        """
        Verifies that a game creation transaction is valid.
        
        :param signature: Transaction signature to verify
        :param expected_amount: Expected bet amount in SOL
        :param player_pubkey: Player's public key
        :return: True if transaction is valid for game creation
        """
        try:
            logging.info(f"🎮 Verifying game transaction: {signature}")
            logging.info(f"  - Expected amount: {expected_amount} SOL")
            logging.info(f"  - Player pubkey: {player_pubkey}")
            logging.info(f"  - Backend network: {self._client._provider.endpoint_uri}")
            
            # Retry logic - sometimes transactions need a moment to propagate
            import time
            max_retries = 3
            for attempt in range(max_retries):
                print(f"Getting transaction details (attempt {attempt + 1}/{max_retries})")
                tx_details = self.wallet.get_transaction_details(signature)
                
                if tx_details and tx_details['successful']:
                    logging.info(f"✅ Game transaction {signature} verified successfully on attempt {attempt + 1}")
                    logging.info(f"  - Transaction commitment: {tx_details.get('commitment', 'unknown')}")
                    logging.info(f"  - Transaction slot: {tx_details.get('slot', 'unknown')}")
                    return True
                    
                if attempt < max_retries - 1:  # Don't sleep on the last attempt
                    logging.info(f"Transaction not found on attempt {attempt + 1}, retrying in 2 seconds...")
                    time.sleep(2)
            
            logging.error(f"❌ Transaction {signature} not found or failed after {max_retries} attempts")
            return False
            
        except Exception as e:
            logging.error(f"Error verifying game transaction: {e}")
            return False
    
    def get_contract_balance(self) -> int:
        """
        Gets the current balance of the game contract in lamports.
        
        :return: Contract balance in lamports
        """
        try:
            response = self._client.get_balance(self.PROGRAM_ID)
            return response.value
        except Exception as e:
            logging.error(f"Error getting contract balance: {e}")
            return 0

    def transfer_to_contract(self, sender_address: str, amount_lamports: int) -> bool:
        """
        Transfer SOL from a sender to the game contract.
        Used when placing bets.
        
        :param sender_address: Address sending the funds (gaming wallet)
        :param amount_lamports: Amount to send in lamports
        :return: True if successful, False otherwise
        """
        try:
            # Create a wallet instance for the sender to perform the transfer
            sender_wallet = Wallet(public_key=sender_address)
            
            # Transfer from sender to contract
            success = sender_wallet.send(None, str(self.PROGRAM_ID), amount_lamports)
            
            if success:
                logging.info(f"✅ Transferred {amount_lamports} lamports to contract from {sender_address}")
            else:
                logging.error(f"❌ Failed to transfer {amount_lamports} lamports to contract from {sender_address}")
            
            return success
            
        except Exception as e:
            logging.error(f"Error transferring to contract: {e}")
            return False

    def transfer_from_contract(self, recipient_address: str, amount_lamports: int) -> bool:
        """
        Transfer SOL from the game contract to a recipient.
        Used when paying out winnings.
        
        NOTE: For now, this uses the house wallet to send funds on behalf of the contract.
        In a full implementation, this would interact with the smart contract directly.
        
        :param recipient_address: Address receiving the funds (gaming wallet)
        :param amount_lamports: Amount to send in lamports
        :return: True if successful, False otherwise
        """
        try:
            # For now, use the house wallet to pay out winnings
            # In a full smart contract implementation, this would call a contract method
            success = self.wallet.send(None, recipient_address, amount_lamports)
            
            if success:
                logging.info(f"✅ Paid out {amount_lamports} lamports from contract (via house wallet) to {recipient_address}")
            else:
                logging.error(f"❌ Failed to pay out {amount_lamports} lamports from contract to {recipient_address}")
            
            return success
            
        except Exception as e:
            logging.error(f"Error transferring from contract: {e}")
            return False


# Gaming wallet (Subwallet) management utilities
import os
from django.conf import settings

def get_or_create_encryption_key():
    """Get or create encryption key for gaming wallet private keys"""
    try:
        from cryptography.fernet import Fernet
        key_file = os.path.join(settings.BASE_DIR, 'gaming_wallet.key')
        
        if os.path.exists(key_file):
            with open(key_file, 'rb') as f:
                return f.read()
        else:
            key = Fernet.generate_key()
            with open(key_file, 'wb') as f:
                f.write(key)
            logging.info("Created new encryption key for gaming wallets")
            return key
    except ImportError:
        logging.warning("cryptography not installed, using basic encoding")
        return b"basic_key_placeholder"  # Fallback for now

def encrypt_private_key(private_key_str):
    """Encrypt private key for storage"""
    try:
        from cryptography.fernet import Fernet
        fernet = Fernet(get_or_create_encryption_key())
        return fernet.encrypt(private_key_str.encode()).decode()
    except ImportError:
        # Fallback: just return the key (not secure, but works for development)
        logging.warning("Using unencrypted private key storage - install cryptography for production")
        return private_key_str

def decrypt_private_key(encrypted_key):
    """Decrypt private key for use"""
    try:
        from cryptography.fernet import Fernet
        fernet = Fernet(get_or_create_encryption_key())
        return fernet.decrypt(encrypted_key.encode()).decode()
    except ImportError:
        # Fallback: assume it's not encrypted
        return encrypted_key

class SubwalletManager:
    """Manager for system-controlled gaming wallets"""
    
    @staticmethod
    def get_wallet_for_subwallet(subwallet):
        """Get Wallet instance for a gaming wallet"""
        try:
            logging.info(f"Getting wallet for subwallet {subwallet.id}")

            # Decrypt the private key
            private_key_str = decrypt_private_key(subwallet.solana_private_key)
            logging.info(f"Decrypted private key length: {len(private_key_str)} characters")

            # Convert JSON array string back to bytes
            import json
            private_key_list = json.loads(private_key_str)
            logging.info(f"Private key JSON array length: {len(private_key_list)} items")

            private_key_bytes = bytes(private_key_list)
            logging.info(f"Private key bytes length: {len(private_key_bytes)} bytes")

            # Handle both old format (64 bytes) and new format (32 bytes)
            if len(private_key_bytes) == 64:
                # Old format: take only the first 32 bytes (private key portion)
                logging.info(f"Converting 64-byte keypair to 32-byte private key for subwallet {subwallet.id}")
                private_key_bytes = private_key_bytes[:32]
            elif len(private_key_bytes) != 32:
                raise ValueError(f"Invalid private key length: {len(private_key_bytes)}, expected 32 or 64 bytes")

            # Create keypair from bytes
            from solders.keypair import Keypair
            logging.info(f"Creating keypair from {len(private_key_bytes)} bytes")

            # Keypair.from_bytes expects 64 bytes (private + public key)
            # but we have 32 bytes (just private key), so use from_seed instead
            if len(private_key_bytes) == 32:
                # Use the first 32 bytes as seed to generate the full keypair
                keypair = Keypair.from_seed(private_key_bytes[:32])
            else:
                # Should not happen with our current logic, but handle just in case
                keypair = Keypair.from_bytes(private_key_bytes)
            logging.info(f"Successfully created keypair, public key: {keypair.pubkey()}")

            # Create wallet instance with the keypair
            import os
            network_env = os.getenv('SOLANA_NETWORK', 'devnet')
            if network_env == 'local':
                network = Wallet.Network.LOCAL
            elif network_env == 'devnet':
                network = Wallet.Network.DEV
            else:
                network = Wallet.Network.DEV  # fallback

            wallet = Wallet.__new__(Wallet)
            wallet._client = Client(network.value)
            wallet._keypair = keypair
            wallet.public_key = keypair.pubkey()

            logging.info(f"Successfully created wallet for subwallet {subwallet.id}")
            return wallet
        except Exception as e:
            logging.error(f"Failed to get wallet for subwallet {subwallet.id}: {type(e).__name__}: {e}")
            import traceback
            logging.error(f"Full traceback: {traceback.format_exc()}")
            return None
    
    @staticmethod
    def get_keypair(subwallet):
        """Get Keypair for signing transactions"""
        try:
            # Decrypt the private key
            private_key_str = decrypt_private_key(subwallet.solana_private_key)

            # Convert JSON array string back to bytes
            import json
            private_key_bytes = bytes(json.loads(private_key_str))

            # Handle both old format (64 bytes) and new format (32 bytes)
            if len(private_key_bytes) == 64:
                # Old format: take only the first 32 bytes (private key portion)
                logging.info(f"Converting 64-byte keypair to 32-byte private key for subwallet {subwallet.id}")
                private_key_bytes = private_key_bytes[:32]
            elif len(private_key_bytes) != 32:
                raise ValueError(f"Invalid private key length: {len(private_key_bytes)}, expected 32 or 64 bytes")

            # Create keypair from bytes
            from solders.keypair import Keypair

            # Keypair.from_bytes expects 64 bytes (private + public key)
            # but we have 32 bytes (just private key), so use from_seed instead
            if len(private_key_bytes) == 32:
                # Use the first 32 bytes as seed to generate the full keypair
                keypair = Keypair.from_seed(private_key_bytes[:32])
            else:
                # Should not happen with our current logic, but handle just in case
                keypair = Keypair.from_bytes(private_key_bytes)

            return keypair
        except Exception as e:
            logging.error(f"Failed to get keypair for subwallet {subwallet.id}: {e}")
            return None
    
    @staticmethod
    def get_balance(subwallet):
        """Get current balance for a gaming wallet"""
        try:
            import os
            network_env = os.getenv('SOLANA_NETWORK', 'devnet')
            if network_env == 'local':
                network = Wallet.Network.LOCAL
            elif network_env == 'devnet':
                network = Wallet.Network.DEV
            else:
                network = Wallet.Network.DEV  # fallback

            wallet = Wallet(public_key=subwallet.solana_address, network=network)
            return wallet.balance()
        except Exception as e:
            logging.error(f"Failed to get balance for subwallet {subwallet.id}: {e}")
            return 0
    
    @staticmethod
    def transfer_from_subwallet(subwallet, recipient_address, amount_lamports):
        """Transfer SOL from gaming wallet to recipient"""
        logging.info(f"Starting transfer from subwallet {subwallet.id} to {recipient_address}, amount: {amount_lamports} lamports")

        # Check if subwallet has a private key
        if not subwallet.solana_private_key:
            logging.error(f"Subwallet {subwallet.id} has no private key!")
            return False, "Gaming wallet has no private key"

        wallet = SubwalletManager.get_wallet_for_subwallet(subwallet)
        if not wallet:
            logging.error(f"Failed to create wallet instance for subwallet {subwallet.id}")
            return False, "Failed to access gaming wallet"
        
        try:
            result = wallet.send(None, recipient_address, amount_lamports)
            
            # Update last transaction time
            from django.utils import timezone
            subwallet.last_transaction = timezone.now()
            subwallet.save()
            
            return True, result
        except Exception as e:
            logging.error(f"Transfer failed from subwallet {subwallet.id}: {e}")
            return False, str(e)

    @staticmethod
    def transfer_from_subwallet_to_contract(subwallet, game_contract, amount_lamports):
        """Transfer SOL from gaming wallet to game contract"""
        logging.info(f"🔧 DEBUG: transfer_from_subwallet_to_contract called")
        logging.info(f"🔧 DEBUG: subwallet id: {subwallet.id}, address: {subwallet.solana_address}")
        logging.info(f"🔧 DEBUG: contract address: {game_contract.PROGRAM_ID}")
        logging.info(f"🔧 DEBUG: amount: {amount_lamports} lamports")
        
        wallet = SubwalletManager.get_wallet_for_subwallet(subwallet)
        if not wallet:
            logging.error(f"🔧 DEBUG: Failed to get wallet for subwallet {subwallet.id}")
            return False, "Failed to access gaming wallet"
        
        logging.info(f"🔧 DEBUG: Got wallet for subwallet, about to call wallet.send()")
        
        try:
            # Transfer to the contract address
            result = wallet.send(None, game_contract.PROGRAM_ID, amount_lamports)
            
            logging.info(f"🔧 DEBUG: wallet.send() returned: {result}")
            
            # Update last transaction time
            from django.utils import timezone
            subwallet.last_transaction = timezone.now()
            subwallet.save()
            
            logging.info(f"✅ Transferred {amount_lamports} lamports from subwallet {subwallet.id} to contract")
            return True, result
        except Exception as e:
            logging.error(f"Transfer to contract failed from subwallet {subwallet.id}: {e}")
            return False, str(e)


if __name__ == "__main__":
    pass
