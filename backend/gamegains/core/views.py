from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .wallet import Wallet
from .models import BlackJack
from .blackjack import BlackJack as BlackJackGame


wallet = Wallet(network=Wallet.Network.DEV)


@ensure_csrf_cookie
@api_view(["GET"])
def index(request):
    return Response({"status": 200, "payload": "OK"})

@ensure_csrf_cookie
@api_view(["GET"])
def token(request):
    """
    Returns the public key of the wallet.
    """
    return Response({"status": 200, "house_key": str(wallet.public_key)})

@ensure_csrf_cookie
@api_view(["POST"])
def create_blackjack(request):
    """
    Creates a blackjack game and returns the game ID.
    Requires: 
    - key: The public key of the wallet.
    - bet: The amount to bet in the game.
    """
    key = request.data.get("key")
    bet_amount = request.data.get("bet")
    current_games = BlackJack.objects.filter(finished=False).filter(wallet=key).all()
    if len(current_games) > 0:
        return Response({"status": 400, "error": "You already have an active game."})

    bj = BlackJack.objects.create(
        wallet=str(wallet.public_key),
        bet=bet_amount,  # Placeholder for bet amount
        seed=0,  # TODO: generate this from the blockchain
    )

    return Response({"status": 200, "game_id": bj.id})

@ensure_csrf_cookie
@api_view(["GET", "POST"])
def play_blackjack(request, game_id):
    """
    Plays an action in an existing blackjack game.
    if method is GET, it returns the current game state.
    if method is POST, it performs an action in the game.
    Actions must be one of:
    - hit: Take another card.
    - stand: End your turn.
    - double_down: Double your bet and take one more card.
    if POST, requires:
    - action: The action to perform in the game.
    """
    bj = BlackJack.objects.filter(id=game_id).first()
    if not bj:
        return Response({"status": 404, "error": "Game not found."})
    game = bj.game_state()

    if request.method == "POST":
        action = request.data.get("action")  # TODO we need to send an "action" to the backend
        if action not in ["hit", "stand", "double_down"]:
            return Response({"status": 400, "error": "Invalid action."})
        if action == "doubledown":
            if game.hits > 0:
                return Response({
                    "status": 400, "error": "You can only double down on your first turn."
                })
            game.double_down()
            game.finish()
        elif action == "hit":
            if BlackJackGame.calculate_hand_value(game.player_hand) >= 21:
                return Response({
                    "status": 400, "error": "You cannot hit, you are already at or over 21."
                })
            game.hit()
            if BlackJackGame.calculate_hand_value(game.player_hand) > 21:
                game.finish()
        elif action == "stand":
            game.finish()

    return Response({
        "status": 200, "game_id": bj.id, 
        "state": game.game_state_showing()
    })
