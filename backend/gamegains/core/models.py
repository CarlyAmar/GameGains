from django.db import models
from rest_framework import serializers
from .blackjack import BlackJack as BlackJackGame
import random
import hashlib
from typing import List

import logging

logger = logging.getLogger(__name__)


class UserProfile(models.Model):
    """
    Model to store user profile information.
    """
    id: int  # Annotation for ID field added automatically by Django

    # Each field here is an authentication method

    # NOTE: this is NOT 1-to-1 because the user may not have registered
    user = models.ForeignKey('auth.User', on_delete=models.CASCADE, related_name='profile', null=True)
    solana_wallet = models.CharField(max_length=255, unique=True, null=True)  # User-controlled wallet
    is_anon = models.BooleanField(default=False)  # Whether the user is anonymous


    @property
    def gaming_wallet_address(self):
        """Get the gaming wallet address"""
        try:
            return self.subwallet.solana_address
        except:
            return None

    @property
    def gaming_wallet_balance(self):
        """Get the cached gaming wallet balance"""
        try:
            return float(self.subwallet.cached_balance)
        except:
            return 0.0

    def user_info(self) -> dict:
        info = {
            "profile_id": self.id,
            "user_id": self.user.id if self.user else None,
            "username": self.user.username if self.user else None,
            "solana_wallet": self.solana_wallet if self.solana_wallet else None,  # User's personal wallet
            "gaming_wallet": self.gaming_wallet_address,  # System-controlled gaming wallet
            "gaming_balance": self.gaming_wallet_balance  # Gaming wallet balance
        }
        if self.user:
            info["user"] = {
                "id": self.user.id,
                "username": self.user.username,
                "last_login": self.user.last_login,
                "date_joined": self.user.date_joined,
            }
        return info

    def __str__(self) -> str:
        if self.user and self.user.username:
            return f"{self.id} - {self.user.username}"
        return f"{self.id}"


class Subwallet(models.Model):
    """
    Model to store gaming wallet information.
    Each UserProfile has exactly one Subwallet (gaming wallet) that GameGains controls.
    """
    id: int  # Annotation for ID field added automatically by Django
    
    # 1:1 relationship - each UserProfile has exactly one gaming wallet
    user_profile = models.OneToOneField(UserProfile, on_delete=models.CASCADE, related_name='subwallet')

    # System-controlled Solana gaming wallet
    solana_address = models.CharField(max_length=255, unique=True)  # Public key
    solana_private_key = models.CharField(max_length=500)  # Encrypted private key
    
    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    last_transaction = models.DateTimeField(null=True, blank=True)
    
    # Balance cache for performance
    cached_balance = models.DecimalField(max_digits=20, decimal_places=9, default=0)
    balance_updated_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"Gaming wallet for {self.user_profile.id}"

    @classmethod
    def create_for_profile(cls, user_profile):
        """Create a new gaming wallet with generated keys for a UserProfile"""
        # Check if subwallet already exists to prevent duplicates
        try:
            existing = cls.objects.get(user_profile=user_profile)
            logger.info(f"Gaming wallet already exists for UserProfile {user_profile.id}")
            return existing
        except cls.DoesNotExist:
            pass  # Continue with creation
            
        from solders.keypair import Keypair
        from .wallet import encrypt_private_key
        
        # Generate new Solana keypair
        keypair = Keypair()
        solana_address = str(keypair.pubkey())
        
        # Convert keypair to JSON array string and encrypt it
        # Get only the private key portion (first 32 bytes) from the keypair
        private_key_bytes = bytes(keypair)[:32]  # Only take the first 32 bytes (private key)
        private_key_json = f"[{','.join(str(b) for b in private_key_bytes)}]"
        encrypted_private_key = encrypt_private_key(private_key_json)
        
        try:
            return cls.objects.create(
                user_profile=user_profile,
                solana_address=solana_address,
                solana_private_key=encrypted_private_key
            )
        except Exception as e:
            # Handle race condition - try to get existing one
            try:
                existing = cls.objects.get(user_profile=user_profile)
                logger.info(f"Gaming wallet created concurrently for UserProfile {user_profile.id}")
                return existing
            except cls.DoesNotExist:
                logger.error(f"Failed to create gaming wallet for UserProfile {user_profile.id}: {e}")
                raise e


class CommonFields(models.Model):
    """
    Common fields for all models.
    """
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True

class GameCommonFields(CommonFields):
    """
    Common fields for all game-related models.
    """
    # name = models.CharField(max_length=255)
    # user = models.ForeignKey(
    #     'auth.User', on_delete=models.CASCADE, related_name='games'
    # )

    class Meta:
        abstract = True


class BlackjackSerializer(serializers.ModelSerializer):
    """
    Serializer for BlackJack model.
    """
    class Meta:
        model = 'BlackJack'
        fields = [
            'id', 'wallet', 'bet', 'hits', 'doubledown', 
            'won', 'finished', 'created_at', 'updated_at'
        ]

class BlackJack(GameCommonFields):
    """
    Model for BlackJack game.
    """
    id: int
    wallet = models.CharField(max_length=255)
    bet = models.DecimalField(max_digits=10, decimal_places=2)
    # Track hands to deduce game state and deck state
    seed = models.IntegerField(default=0)  # Get this from the blockchain at creation
    salt = models.IntegerField(default=random.randint(0, 1000000))  # Random salt for the game, so the hash cannot be reverse-engineered
    hits = models.IntegerField(default=0)  # Number of hits taken by the player
    doubledown = models.BooleanField(default=False)

    # Smart contract integration fields
    contract_game_id = models.CharField(max_length=128, null=True, blank=True)  # Contract game session ID
    contract_tx = models.CharField(max_length=128, null=True, blank=True)  # Contract creation transaction

    # These fields aren't needed for game state, but are useful for indexing matches
    won = models.BooleanField(default=False)
    finished = models.BooleanField(default=False)
    payout_processed = models.BooleanField(default=False)  # Track if payout has been processed

    def __str__(self):
        return f"BlackJack Game {self.id} - {self.hits}"

    def game_state(self) -> BlackJackGame:
        """
        Returns the current state of the game.
        """
        bj = BlackJackGame(
            self.seed, hits=self.hits, doubledown=self.doubledown, 
            finished=self.finished
        )
        return bj

    def set_state(self, game: BlackJackGame):
        """
        Sets the game state from a BlackJackGame instance.
        This will update the model fields accordingly.
        """
        self.hits = game.hits
        self.doubledown = game.doubledown
        self.finished = game.finished
        if game.finished:
            self.won = game._won
        self.save()

    @property
    def sha256(self) -> str:
        """Returns the SHA256 of the game seed (+salt)."""
        return hashlib.sha256(self.hashstring.encode()).hexdigest()

    @property
    def hashstring(self) -> str:
        """Returns the hashstring for the game."""
        return f"{self.seed}{self.id}{self.salt}"


# Django signals for automatic subwallet creation
from django.db.models.signals import post_save
from django.dispatch import receiver

@receiver(post_save, sender=UserProfile)
def create_gaming_wallet(sender, instance, created, **kwargs):
    """Automatically create a gaming wallet when a new UserProfile is created"""
    if created:
        try:
            Subwallet.create_for_profile(instance)
            logger.info(f"Created gaming wallet for UserProfile {instance.id}")
        except Exception as e:
            logger.error(f"Failed to create gaming wallet for UserProfile {instance.id}: {e}")
