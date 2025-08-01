from .cards import Deck, Card
import random

class BlackJack:
    def __init__(self, seed: int = 0, hits: int = 0, doubledown: bool = False, finished: bool = False):
        """
        Initializes a BlackJack game instance.
        If hits, doubledown, and finished are provided, it will simulate a game to that point
        """
        self._seed = seed
        self.deck = Deck(seed)
        self.player_hand = []
        self.dealer_hand = []
        self.hits = 0
        self.doubledown = False
        self._won = False
        self.finished = False

        if hits > 0 or doubledown or finished:
            self.simulate(hits, doubledown, finished)
        else:
            self.deal_initial_cards()

    @property
    def won(self) -> bool:
        return self._won

    def deal_initial_cards(self):
        self.player_hand.append(self.deck.deal())
        self.dealer_hand.append(self.deck.deal())
        self.player_hand.append(self.deck.deal())
        self.dealer_hand.append(self.deck.deal())

    def hit(self):
        if self.finished:
            raise ValueError("Game is already finished.")
        if self.calculate_hand_value(self.player_hand) >= 21:
            raise ValueError("You cannot hit, your hand value is already 21 or more.")
        self.player_hand.append(self.deck.deal())
        self.hits += 1
        if self.calculate_hand_value(self.player_hand) > 21:
            self.finish()

    def double_down(self):
        if self.finished:
            raise ValueError("Game is already finished.")
        if self.hits > 0:
            raise ValueError("You can only double down on your first turn.")
        if self.doubledown:
            raise ValueError("You have already doubled down in this game.")
        self.doubledown = True
        self.hit()
        if not self.finished:
            self.finish()

    def finish(self):
        if self.finished:
            raise ValueError("Game is already finished.")
        self.finished = True
        # Here you would implement the logic to determine if the player won or lost
        # For now, we will just set won to False as a placeholder
        self._dealer_turn()
        winner = self.evaluate_winner()
        if winner == "player":
            self._won = True
        elif winner == "dealer":
            self._won = False
        else:
            # In case of a draw, we can decide to not change the won status        
            self._won = False

    @staticmethod
    def calculate_hand_value(hand: list[Card]) -> int:
        """Calculates the total value of a hand."""
        value = 0
        aces = 0
        for card in hand:
            if card.rank in [11, 12, 13]:
                value += 10 # J, Q, K are worth 10
            elif card.rank == 1:
                aces += 1
                value += 11
            else:
                value += card.rank
        # Adjust for aces
        while value > 21 and aces > 0:
            value -= 10
            aces -= 1
        return value
    
    def _dealer_turn(self):
        """Implements the dealer's turn logic."""
        while self.calculate_hand_value(self.dealer_hand) < 17:
            self.dealer_hand.append(self.deck.deal())

    def evaluate_winner(self):
        """
        Evaluates who is currently winning the game.
        DOES NOT MUTATE THE GAME STATE.
        """
        player_value = self.calculate_hand_value(self.player_hand)
        dealer_value = self.calculate_hand_value(self.dealer_hand)
        
        if dealer_value > 21:
            return "player"
        if player_value > 21:
            return "dealer"
        if player_value > dealer_value:
            return "player"
        elif player_value < dealer_value:
            return "dealer"
        else:
            return "draw"
        
    def simulate(self, hits: int, doubledown: bool, finished: bool):
        """
        Simulates the game logic for BlackJack.
        This will allow you to then send the game state to 
        the frontend after the state has been restored.
        
        :param hits: Number of hits taken by the player.
        :param doubledown: Whether the player doubled down.
        """
        self.deck = Deck(self._seed)
        self.deal_initial_cards()
        
        if self.doubledown:
            self.double_down()
        else:
            for _ in range(hits):
                self.hit()
        dealer_value = self.calculate_hand_value(self.dealer_hand)
        player_value = self.calculate_hand_value(self.player_hand)
        if not self.finished and (finished or player_value > 21 or dealer_value > 21):
            self.finish()

    def game_state_showing(self) -> dict:
        """
        Returns the current game state for display purposes.
        This will not include the dealer's hand, as it is hidden until the end.
        """
        dealer_showing = self.dealer_hand if self.finished else self.dealer_hand[:1]  # Show only one dealer card if not finished
        player_encoded = [str(card) for card in self.player_hand]
        dealer_encoded = [str(card) for card in dealer_showing]
        return {
            "player_hand": player_encoded,
            "dealer_hand": dealer_encoded,  # Show only one dealer card
            "player_value": self.calculate_hand_value(self.player_hand),
            "dealer_value": self.calculate_hand_value(dealer_showing),
            "hits": self.hits,
            "doubledown": self.doubledown,
            "finished": self.finished,
            "won": self._won,
        }
