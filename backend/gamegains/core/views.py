from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .wallet import Wallet
from .models import BlackJack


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
def play_blackjack(request):
    """
    Creates a blackjack game and returns the game ID.
    """
    key = request.data.get("key")
    bet_amount = request.data.get("bet")
    current_games = BlackJack.objects.filter(finished=False).filter(wallet=key).all()
    if len(current_games) > 0:
        return Response({"status": 400, "error": "You already have an active game."})

    BlackJack bj = BlackJack.objects.create(
        wallet=str(wallet.public_key),
        bet=0,  # Placeholder for bet amount
        dealer_hand="",
        player_hand="",
        status="start"
    )

@ensure_csrf_cookie
@api_view(["GET"])
def blackjack_state(request, game_id):
    """
    Returns the state of a Blackjack game.
    """
    # This is a placeholder for the actual implementation
    return Response({"status": 200, "game_id": game_id, "state": "Game state data here"})
