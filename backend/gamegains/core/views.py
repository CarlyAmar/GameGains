from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .wallet import Wallet
from .models import BlackJack
from .blackjack import BlackJack as BlackJackGame
import logging
from solders.pubkey import PubKey
from django.db import transaction
from django.db.utils import IntegrityError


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
    - key: The public key of the user wallet.
    - bet: The amount to bet in the game.
    """
    key = request.data.get("key")
    if not key or not isinstance(key, str):
        return Response({"status": 400, "error": "Invalid or missing public key."})
    try:
        key = PubKey(key)
    except ValueError:
        return Response({"status": 400, "error": "Invalid public key format."})

    # Check bet amount
    bet_amount = request.data.get("bet")
    if not isinstance(bet_amount, (int, float)):
        return Response({"status": 400, "error": "Bet amount must be a number."})
    if bet_amount is None or bet_amount <= 0:
        return Response({"status": 400, "error": "Invalid bet amount."})

    # Check user balance
    try:
        user_balance = Wallet(public_key=key).balance()
    except Exception as e:
        logging.error(f"Failed to retrieve user balance: {e}")
        return Response({"status": 500, "error": "Failed to retrieve user balance."})
    if user_balance < bet_amount:
        return Response({"status": 400, "error": "Insufficient balance."})

    # Wrap creation in an atomic transaction to ensure only 1 game can ever be
    # active at a time per user
    try:
        with transaction.atomic():
            # Re-check for active games inside the transaction
            current_games = BlackJack.objects.select_for_update().filter(
                finished=False, wallet=key
            ).exists()

            if current_games:
                return Response({"status": 400, "error": "You already have an active game."})

            bj = BlackJack.objects.create(
                wallet=key,
                bet=bet_amount,
                seed=0,
            )
    except IntegrityError:
        return Response({"status": 400, "error": "Game creation failed due to concurrent request."})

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
    requires:
    - key: The public key of the user wallet.
    if POST, requires:
    - action: The action to perform in the game.
    """
    key = request.data.get("key")  # Checks for both GET and POST requests for privacy
    bj = BlackJack.objects.filter(id=game_id).first()
    if not bj:
        return Response({"status": 404, "error": "Game not found."})
    if str(key) != str(bj.wallet):
        return Response({"status": 403, "error": "You are not allowed to play this game."})

    game = bj.game_state()

    if request.method == "POST":
        if game.finished:
            return Response({"status": 400, "error": "Game is already finished."})
        action = request.data.get("action")  # TODO we need to send an "action" to the backend
        if not isinstance(action, str):
            return Response({"status": 400, "error": "Invalid action format."})
        if action not in ["hit", "stand", "double_down"]:
            return Response({"status": 400, "error": "Invalid action."})
        if action == "double_down":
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
        else:
            return Response({"status": 400, "error": "Invalid action."})

    bj.set_state(game)  # update the saved state with the latest move

    return Response({
        "status": 200, "game_id": bj.id, 
        "state": game.game_state_showing()
    })
