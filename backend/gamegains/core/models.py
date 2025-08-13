from django.db import models
from rest_framework import serializers
from .blackjack import BlackJack as BlackJackGame
import random
import hashlib
from typing import List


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

    def subwallets(self) -> List:
        """
        Returns all subwallets associated with this user profile.
        """
        return list(Subwallet.objects.filter(user_profile=self.id))

    def user_info(self) -> dict:
        info = {
            "profile_id": self.id,
            "user_id": self.user.id if self.user else None,
            "username": self.user.username if self.user else None,
            "solana_wallet": self.solana_wallet if self.solana_wallet else None,
            "subwallets": [str(subwallet) for subwallet in self.subwallets()]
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
    Model to store subwallet information.
    """
    id: int  # Annotation for ID field added automatically by Django
    user_profile = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name='subwallets')

    # Add new fields based on what is needed to use the wallet
    solana = models.CharField(max_length=255, unique=True, null=True)  # GG-controlled Solana wallet
    solana_private_key = models.CharField(max_length=255, null=True)  # Private key for the Solana wallet
    # TODO: Add additional wallet types

    def __str__(self) -> str:
        return f"{self.id}"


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

    # These fields aren't needed for game state, but are useful for indexing matches
    won = models.BooleanField(default=False)
    finished = models.BooleanField(default=False)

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
