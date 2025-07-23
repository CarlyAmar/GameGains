import enum
import random
from typing import List


class Card:
    class suit(enum.Enum):
        """Suit enum for cards"""
        HEARTS = "Hearts"
        DIAMONDS = "Diamonds"
        CLUBS = "Clubs"
        SPADES = "Spades"

        def short(self):
            """Returns the short representation of the suit."""
            return self.value[0].upper()


    def __init__(self, suite: suit, rank: int):
        self.suite = suite
        self.rank = rank

    def __str__(self):
        if self.rank == 1:
            rank_str = "A"
        elif self.rank == 11:
            rank_str = "J"
        elif self.rank == 12:
            rank_str = "Q"
        elif self.rank == 13:
            rank_str = "K"
        else:
            rank_str = str(self.rank)
        suite_short = self.suite.short()
        return f"{rank_str}{suite_short}"


class Deck:
    def __init__(self, seed: int = 0):
        """
        Initializes a standard deck of 52 playing cards.
        :param seed: if None, will be ordered deck. If default, it will be a default-shuffled deck.
                     otherwise, it will be shuffled with the given seed.
        """
        self.cards = [Card(suit, rank) for suit in Card.suit for rank in range(1, 14)]
        self.seed = seed
        # important: Use an independent randomizer object instead of the global one
        # shuffle deck upon initialization, this will define the game state.
        if seed is not None:
            random.Random(seed).shuffle(self.cards)

    def deal(self) -> Card:
        if len(self.cards) == 0:
            raise ValueError("No more cards in the deck to deal.")
        return self.cards.pop(0)
