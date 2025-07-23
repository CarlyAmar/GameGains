#!/usr/bin/env python3
"""
Wallet class for interacting with the Solana blockchain.
"""
import os
import pathlib
import enum
import json
from typing import Union
import base58
from solana.rpc.api import Client
from solders.keypair import Keypair
from solders.system_program import transfer, TransferParams
from solders.transaction import VersionedTransaction
from solders.message import MessageV0
from solders.pubkey import Pubkey
import logging


_keypair_path = None
def _autodetect_path():
    try:
        _keypair_path = os.path.join(pathlib.Path.home(), ".config", "solana", "id.json")
    except:
        try:
            _keypair_path = os.path.join('/', ".solana", "id.json")
        except:
            print("Failed to autodetect keypair path. Please set the _keypair_path variable manually.")

class Wallet:
    """
    Wallet class for interacting with the Solana blockchain.
    """

    class Network(enum.Enum):
        """Network enum for Solana"""
        MAIN = "https://api.mainnet-beta.solana.com"
        DEV = "https://api.devnet.solana.com"
        TEST = "https://api.testnet.solana.com"

    def __init__(self, public_key: Union[str, None] = None, network: Network = Network.DEV):
        """
        Initializes the Wallet with a public key and connects to the Solana network.
        If no public key is provided, it will load the keypair from the default path.
        :param public_key: Optional; If provided, this will be used as the public key.
        :param network: The Solana network to connect to. Defaults to DEV.
        """
        self._client = Client(network.value)
        assert self._client.is_connected()
        if public_key is None:
            if _keypair_path is None:
                raise EnvironmentError("No public key provided and _keypair_path is not set. Please set the _keypair_path variable.")
            with open(_keypair_path, "r", encoding="utf-8") as f:
                secret_key = json.load(f)
            self._keypair = Keypair.from_bytes(bytes(secret_key))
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

    def send(self, sender: Union[str, None], reciever: Union[str, None], lamports: int) -> str:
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
        if not sender:
            sender = self.public_key
            reciever = base58.b58decode(reciever)
        if not reciever:
            reciever = self.public_key
            sender = base58.b58decode(sender)

        sender_pub = Pubkey(sender) if not isinstance(sender, Pubkey) else sender
        reciever_pub = Pubkey(reciever) if not isinstance(reciever, Pubkey) else reciever

        # Get recent blockhash
        recent_blockhash = self._client.get_latest_blockhash().value.blockhash

        # Create a transfer instruction
        instruction = transfer(
            TransferParams(from_pubkey=sender_pub, to_pubkey=reciever_pub, lamports=lamports)
        )

        # 5. Compile the message for a versioned transaction
        message = MessageV0.try_compile(
            payer=sender_pub,
            instructions=[instruction],
            recent_blockhash=recent_blockhash,
            address_lookup_table_accounts=[]
            # Optional: add other signers if needed
        )

        # 6. Create and sign the versioned transaction
        transaction = VersionedTransaction(message, [self._keypair])

        # 7. Send the transaction
        try:
            # Use send_raw_transaction for VersionedTransaction
            result = self._client.send_raw_transaction(bytes(transaction))
            print(f"Transaction sent: {result.value}")
        except Exception as e:
            print(f"Error sending transaction: {e}")

        return lamports


if __name__ == "__main__":
    pass
