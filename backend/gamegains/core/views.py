from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_exempt
from django.contrib.auth import authenticate, login as django_login, logout as django_logout
from django.contrib.auth.models import User
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.authtoken.models import Token
from rest_framework import status
from .wallet import Wallet, HouseWallet, SolanaGameContract
from .models import BlackJack
from .blackjack import BlackJack as BlackJackGame
import logging
from django.db import transaction
from django.db.utils import IntegrityError
import random
from django.contrib.auth.hashers import make_password
import secrets
import string
import time
import uuid
import hashlib
from solders.pubkey import Pubkey
from solana.rpc.api import Client
from .solana_contract import get_contract

from .models import UserProfile
from django.contrib.auth.models import User
from django.contrib.auth import authenticate
from rest_framework.authtoken.models import Token
from .logger import get_logger

log = get_logger(__name__)
log.setLevel(logging.DEBUG)


def generate_random_password(length=12):
    """Generate a random password for wallet users"""
    alphabet = string.ascii_letters + string.digits
    return ''.join(secrets.choice(alphabet) for _ in range(length))


def merge_user_accounts(primary_user, secondary_user):
    """
    Merge secondary_user account into primary_user account.
    This handles merging UserProfiles, game data, and other related objects.
    Returns: (success: bool, message: str)
    """
    try:
        with transaction.atomic():
            log.info(f"Merging user {secondary_user.username} (ID: {secondary_user.id}) into {primary_user.username} (ID: {primary_user.id})")

            # Get both user profiles
            secondary_profile = UserProfile.objects.filter(user=secondary_user).first()
            primary_profile, created = UserProfile.objects.get_or_create(user=primary_user)

            if secondary_profile:
                # Merge game data - update BlackJack games to use primary user's wallet
                if secondary_profile.solana_wallet:
                    # Update any BlackJack games from secondary wallet to primary profile
                    games_updated = BlackJack.objects.filter(wallet=secondary_profile.solana_wallet).update(
                        wallet=secondary_profile.solana_wallet  # Keep the wallet address but it will be linked to primary user
                    )
                    log.info(f"Updated {games_updated} BlackJack games during merge")

                # Merge subwallets (OneToOne relationship)
                if hasattr(secondary_profile, 'subwallet') and secondary_profile.subwallet:
                    if hasattr(primary_profile, 'subwallet') and primary_profile.subwallet:
                        # Both have subwallets - keep primary, delete secondary
                        secondary_profile.subwallet.delete()
                        log.info(f"Deleted secondary user's subwallet during merge")
                    else:
                        # Primary has no subwallet, transfer secondary's subwallet
                        secondary_subwallet = secondary_profile.subwallet
                        secondary_subwallet.user_profile = primary_profile
                        secondary_subwallet.save()
                        log.info(f"Transferred subwallet to primary user during merge")
                else:
                    log.info("No subwallet to merge from secondary user")

                # If primary user doesn't have a wallet but secondary does, transfer it
                if not primary_profile.solana_wallet and secondary_profile.solana_wallet:
                    wallet_to_transfer = secondary_profile.solana_wallet
                    # Clear the wallet from secondary first to avoid unique constraint violation
                    secondary_profile.solana_wallet = None
                    secondary_profile.save()
                    # Now set it on primary
                    primary_profile.solana_wallet = wallet_to_transfer
                    primary_profile.save()
                    log.info(f"Transferred wallet {wallet_to_transfer} to primary user")

                # Delete the secondary profile
                secondary_profile.delete()
                log.info(f"Deleted secondary user profile {secondary_profile.id}")

            # Delete secondary user's token
            try:
                secondary_token = Token.objects.get(user=secondary_user)
                secondary_token.delete()
                log.info(f"Deleted secondary user token")
            except Token.DoesNotExist:
                pass

            # Delete the secondary user account
            secondary_username = secondary_user.username
            secondary_user.delete()
            log.info(f"Deleted secondary user account {secondary_username}")

            return True, f"Successfully merged account {secondary_username} into {primary_user.username}"

    except Exception as e:
        log.error(f"Error merging user accounts: {e}")
        return False, f"Failed to merge accounts: {str(e)}"


def get_profile_from_token(request):
    """
    Helper function to get UserProfile from token authentication.
    All UserProfiles now have backing Users, so this is simplified.
    Returns: (user_profile, user, error_response)
    """
    auth_header = request.META.get('HTTP_AUTHORIZATION')
    if not auth_header or not auth_header.startswith('Token '):
        return None, None, Response({
            "status": 401,
            "error": "Authentication credentials were not provided."
        }, status=status.HTTP_401_UNAUTHORIZED)

    token_key = auth_header.split(' ')[1]

    try:
        token = Token.objects.get(key=token_key)
    except Token.DoesNotExist:
        return None, None, Response({
            "status": 401,
            "error": "Invalid token."
        }, status=status.HTTP_401_UNAUTHORIZED)

    if not token.user or not token.user.is_active:
        return None, None, Response({
            "status": 401,
            "error": "Invalid or inactive user."
        }, status=status.HTTP_401_UNAUTHORIZED)

    user = token.user
    try:
        user_profile = UserProfile.objects.get(user=user)
        return user_profile, user, None
    except UserProfile.DoesNotExist:
        # User exists but no profile, create one
        user_profile = UserProfile.objects.create(user=user)
        return user_profile, user, None

wallet = None
game_contract = None
get_wallet = HouseWallet.get_instance
try:
    wallet = get_wallet(Wallet.Network.DEV)
    game_contract = SolanaGameContract(wallet)
    log.info("✅ Wallet and game contract initialized successfully")
except Exception as e:
    log.info(f"Failed to initialize wallet/contract: {e}")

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
    return Response({"status": 200, "house_key": str(get_wallet().public_key)})


@ensure_csrf_cookie
@api_view(["GET"])
def contract_info(request):
    """
    Returns information about the Solana game contract.
    """
    if not game_contract:
        return Response({"status": 500, "error": "Game contract not initialized"})

    try:
        contract_balance = game_contract.get_contract_balance()
        return Response({
            "status": 200,
            "contract_address": str(game_contract.PROGRAM_ID),
            "contract_balance_lamports": contract_balance,
            "contract_balance_sol": contract_balance / 1_000_000_000,  # Convert to SOL
        })
    except Exception as e:
        logging.error(f"Error getting contract info: {e}")
        return Response({"status": 500, "error": "Failed to get contract information"})


@ensure_csrf_cookie
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_active_blackjack(request):
    """
    Check if the user has an active blackjack game.
    Returns game info and state if found, null if none.
    """
    # Get user profile and gaming wallet
    user_prof, user, error_response = get_profile_from_token(request)
    if error_response:
        return error_response

    if not user_prof.subwallet:
        return Response({
            "status": 200, 
            "active_game": None,
            "message": "No gaming wallet found"
        })

    gaming_wallet_address = user_prof.subwallet.solana_address

    try:
        # Find any active games for this user's gaming wallet
        active_game = BlackJack.objects.filter(
            finished=False, 
            wallet=gaming_wallet_address
        ).first()
        
        if active_game:
            game_state = active_game.game_state()
            return Response({
                "status": 200,
                "active_game": {
                    "game_id": active_game.id,
                    "bet": active_game.bet,
                    "state": game_state.game_state_showing()
                }
            })
        else:
            return Response({
                "status": 200,
                "active_game": None
            })
            
    except Exception as e:
        log.error(f"Error checking for active games: {e}")
        return Response({
            "status": 500,
            "error": "Failed to check for active games"
        })


@ensure_csrf_cookie
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def create_blackjack(request):
    """
    Creates a blackjack game using gaming wallet balance.
    Requires: 
    - bet: The amount to bet in the game.
    """
    # Get user profile and gaming wallet
    user_prof, user, error_response = get_profile_from_token(request)
    if error_response:
        return error_response

    if not user_prof.subwallet:
        return Response({
            "status": 400, 
            "error": "Gaming wallet not found. Please set up your gaming wallet first."
        })

    # Check bet amount
    bet_amount = request.data.get("bet")
    if not isinstance(bet_amount, (int, float)):
        return Response({"status": 400, "error": "Bet amount must be a number."})
    if bet_amount is None or bet_amount <= 0:
        return Response({"status": 400, "error": "Invalid bet amount."})

    # Use gaming wallet address as the key for game identification
    gaming_wallet_address = user_prof.subwallet.solana_address

    logger = logging.getLogger(__name__)
    logger.error("DEBUG: Creating blackjack game")
    log.info("Creating blackjack game with gaming wallet")

    # Get FRESH gaming wallet balance from network (not cached)
    try:
        from .wallet import SubwalletManager
        from solders.pubkey import Pubkey
        
        # Get live balance directly from Solana network
        import os
        network = os.getenv('SOLANA_NETWORK', 'local')
        if network == 'devnet':
            rpc_url = "https://api.devnet.solana.com"
        else:  # local
            rpc_url = "http://contracts:8899"
        connection = Client(rpc_url)
        gaming_wallet_pubkey = Pubkey.from_string(user_prof.subwallet.solana_address)
        gaming_balance_lamports = connection.get_balance(gaming_wallet_pubkey).value
        gaming_balance_sol = gaming_balance_lamports / 1_000_000_000
        
        log.info(f"Fresh gaming wallet balance from network: {gaming_balance_sol} SOL ({gaming_balance_lamports} lamports)")
        
        # Update cached balance while we're here
        user_prof.subwallet.cached_balance = gaming_balance_sol
        from django.utils import timezone
        user_prof.subwallet.balance_updated_at = timezone.now()
        user_prof.subwallet.save()
        
    except Exception as e:
        logging.error(f"Failed to retrieve fresh gaming wallet balance: {e}")
        return Response({"status": 500, "error": "Failed to retrieve gaming wallet balance."})
    
    # Account for transaction fees (approximately 0.000005 SOL = 5000 lamports)
    transaction_fee_sol = 0.000010  # Conservative estimate for transaction fees
    required_balance = bet_amount + transaction_fee_sol
    
    if gaming_balance_sol < required_balance:
        return Response({
            "status": 400, 
            "error": f"Insufficient gaming wallet balance. You have {gaming_balance_sol:.6f} SOL, need {required_balance:.6f} SOL (includes {transaction_fee_sol:.6f} SOL for fees)."
        })

    # Wrap creation in an atomic transaction to ensure only 1 game can ever be
    # active at a time per user AND deduct gaming wallet balance
    try:
        with transaction.atomic():
            # Re-check for active games inside the transaction
            current_games = BlackJack.objects.filter(
                finished=False, wallet=gaming_wallet_address
            ).all()

            if len(current_games) > 0:
                # Return the existing game instead of an error
                existing_game = current_games[0]
                game_state = existing_game.game_state()
                return Response({
                    "status": 200, 
                    "game_id": existing_game.id,
                    "resumed": True,
                    "state": game_state.game_state_showing(),
                    "bet": existing_game.bet
                })

            # CRITICAL: Create game session on smart contract BEFORE creating database record
            try:
                from .wallet import SubwalletManager
                
                # Get player's gaming wallet keypair for signing
                gaming_wallet_keypair = SubwalletManager.get_keypair(user_prof.subwallet)
                gaming_wallet_pubkey = Pubkey.from_string(user_prof.subwallet.solana_address)
                
                # Generate unique game ID
                import uuid
                game_id = f"blackjack_{int(time.time())}_{uuid.uuid4().hex[:8]}"
                
                log.info(f"🎮 Creating smart contract game session")
                log.info(f"🎮 Game ID: {game_id}")
                log.info(f"🎮 Player: {gaming_wallet_pubkey}")
                log.info(f"🎮 Bet: {bet_amount} SOL")
                
                # Create game on smart contract
                contract = get_contract()
                success, error, game_data = contract.create_game(
                    player_pubkey=gaming_wallet_pubkey,
                    player_keypair=gaming_wallet_keypair,
                    game_id=game_id,
                    bet_amount_sol=bet_amount,
                    game_type="Blackjack",
                    max_payout_multiplier=250  # 2.5x for blackjack
                )
                
                if not success:
                    log.error(f"Failed to create contract game: {error}")
                    return Response({
                        "status": 400, 
                        "error": f"Failed to create game on blockchain: {error}"
                    })
                
                log.info(f"✅ Created smart contract game session: {game_id}")
                log.info(f"✅ Transaction: {game_data.get('transaction', 'N/A')}")
                
                # Store contract game data for later use
                contract_game_id = game_id
                contract_tx = game_data.get('transaction')
                
            except Exception as e:
                log.error(f"Error creating smart contract game: {e}")
                return Response({
                    "status": 500, 
                    "error": f"Failed to create blockchain game: {str(e)}"
                })

            # Use deterministic seed from contract game ID for reproducible game state
            seed = int(hashlib.sha256(contract_game_id.encode()).hexdigest()[:8], 16) % (2**31 - 1)

            bj = BlackJack.objects.create(
                wallet=gaming_wallet_address,
                bet=bet_amount,
                seed=seed,
                contract_game_id=contract_game_id,
                contract_tx=contract_tx
            )
            bj.set_state(BlackJackGame(seed=bj.seed))  # Initialize the game state

    except IntegrityError:
        # Handle race condition - return existing game if created by concurrent request
        existing_game = BlackJack.objects.filter(
            finished=False, wallet=gaming_wallet_address
        ).first()
        
        if existing_game:
            game_state = existing_game.game_state()
            return Response({
                "status": 200,
                "game_id": existing_game.id,
                "resumed": True,
                "state": game_state.game_state_showing(),
                "bet": existing_game.bet,
                "message": "Concurrent game creation resolved"
            })
        else:
            return Response({
                "status": 500,
                "error": "Game creation failed due to concurrent request."
            })

    # Return the new game with its initial state
    game_state = bj.game_state()
    return Response({
        "status": 200, 
        "game_id": bj.id,
        "resumed": False,
        "state": game_state.game_state_showing(),
        "bet": bj.bet
    })

@ensure_csrf_cookie
@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def play_blackjack(request, game_id):
    """
    Plays an action in an existing blackjack game using gaming wallet.
    if method is GET, it returns the current game state.
    if method is POST, it performs an action in the game.
    Actions must be one of:
    - hit: Take another card.
    - stand: End your turn.
    - double_down: Double your bet and take one more card.
    if POST, requires:
    - action: The action to perform in the game.
    """
    # Get user profile and verify game ownership
    user_prof, user, error_response = get_profile_from_token(request)
    if error_response:
        return error_response

    bj = BlackJack.objects.filter(id=game_id).first()
    if not bj:
        return Response({"status": 404, "error": "Game not found."})

    # Verify that this game belongs to the user's gaming wallet
    if not user_prof.subwallet or str(bj.wallet) != str(user_prof.subwallet.solana_address):
        return Response({"status": 403, "error": "You are not allowed to play this game."})

    game = bj.game_state()
    action = None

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

            # Check FRESH gaming wallet balance for double down
            try:
                # Get live balance directly from Solana network
                from solders.pubkey import Pubkey
                import os
                network = os.getenv('SOLANA_NETWORK', 'local')
                if network == 'devnet':
                    rpc_url = "https://api.devnet.solana.com"
                else:  # local
                    rpc_url = "http://contracts:8899"
                connection = Client(rpc_url)
                gaming_wallet_pubkey = Pubkey.from_string(user_prof.subwallet.solana_address)
                gaming_balance_lamports = connection.get_balance(gaming_wallet_pubkey).value
                gaming_balance_sol = gaming_balance_lamports / 1_000_000_000

                log.info(f"Fresh gaming wallet balance for double down: {gaming_balance_sol} SOL")
            except Exception as e:
                logging.error(f"Failed to retrieve fresh gaming wallet balance: {e}")
                return Response({"status": 500, "error": "Failed to retrieve gaming wallet balance."})

            # Account for transaction fees for double down
            from decimal import Decimal
            double_down_fee_sol = Decimal('0.000010')
            required_balance_double = bj.bet + double_down_fee_sol

            if Decimal(str(gaming_balance_sol)) < required_balance_double:
                return Response({
                    "status": 400,
                    "error": f"Insufficient gaming wallet balance for double down. Need {float(required_balance_double):.6f} SOL (includes {float(double_down_fee_sol):.6f} SOL for fees)."
                })

            # Execute double down on smart contract
            try:
                from .wallet import SubwalletManager

                # Get player's gaming wallet keypair for signing
                gaming_wallet_keypair = SubwalletManager.get_keypair(user_prof.subwallet)
                gaming_wallet_pubkey = Pubkey.from_string(user_prof.subwallet.solana_address)

                log.info(f"🎮 Executing double down on smart contract")
                log.info(f"🎮 Game ID: {bj.contract_game_id}")
                log.info(f"🎮 Player: {gaming_wallet_pubkey}")

                # Execute double down on smart contract (this handles the additional bet transfer)
                contract = get_contract()
                success, error, double_down_data = contract.double_down(
                    player_pubkey=gaming_wallet_pubkey,
                    player_keypair=gaming_wallet_keypair,
                    game_id=bj.contract_game_id
                )

                if not success:
                    log.error(f"Failed to execute double down on contract: {error}")
                    return Response({
                        "status": 400,
                        "error": f"Failed to execute double down on blockchain: {error}"
                    })

                log.info(f"✅ Double down executed on smart contract: {bj.contract_game_id}")
                log.info(f"✅ Transaction: {double_down_data.get('transaction', 'N/A')}")

            except Exception as e:
                log.error(f"Error executing double down on smart contract: {e}")
                return Response({
                    "status": 500,
                    "error": f"Failed to process double down: {str(e)}"
                })

            # Update local game state - the smart contract has already doubled the bet
            bj.bet *= 2  # Double the bet amount locally to match contract
            game.double_down()  # Process double down in game logic (hit once, then stand)
        elif action == "hit":
            if BlackJackGame.calculate_hand_value(game.player_hand) >= 21:
                return Response({
                    "status": 400, "error": "You cannot hit, you are already at or over 21."
                })
            game.hit()
            if BlackJackGame.calculate_hand_value(game.player_hand) > 21 and not game.finished:
                game.finish()
        elif action == "stand":
            game.finish()
        else:
            return Response({"status": 400, "error": "Invalid action."})

    bj.set_state(game)  # update the saved state with the latest move

    # CRITICAL: Process payouts when game finishes (using separate payout tracking)
    log.info(f"🔍 DEBUG: Checking payout conditions - game.finished: {game.finished}, bj.payout_processed: {bj.payout_processed}")
    
    # Check if game finished and we haven't processed payout yet
    needs_payout = game.finished and not bj.payout_processed
    processed = False
    error = None
    
    if needs_payout:
        log.info(f"🔍 DEBUG: Game finished and needs payout processing. Player won: {game.won}")
        
        try:
            # Resolve game on smart contract
            from solders.pubkey import Pubkey
            
            # Calculate payout multiplier based on game result
            if game.won:
                is_blackjack = (len(game.player_hand) == 2 and 
                              BlackJackGame.calculate_hand_value(game.player_hand) == 21)
                
                if is_blackjack:
                    payout_multiplier = 250  # 2.5x for blackjack
                    log.info(f"🎉 Blackjack! Using 2.5x payout multiplier")
                else:
                    payout_multiplier = 200  # 2.0x for regular win
                    log.info(f"🎉 Player won! Using 2.0x payout multiplier")
            else:
                payout_multiplier = 0  # Player lost
                log.info(f"💰 House wins! Player lost")
            
            # Get player pubkey for contract resolution
            player_pubkey = Pubkey.from_string(user_prof.subwallet.solana_address)
            
            log.info(f"🎮 Resolving contract game: {bj.contract_game_id}")
            log.info(f"🎮 Player won: {game.won}")
            log.info(f"🎮 Payout multiplier: {payout_multiplier}")
            
            # Resolve game on smart contract with server authentication
            contract = get_contract()
            success, error, resolution_data = contract.resolve_game(
                game_id=bj.contract_game_id,
                player_pubkey=player_pubkey,
                player_won=game.won,
                payout_multiplier=payout_multiplier,
                bet_amount_sol=float(bj.bet)  # Pass the actual bet amount
            )
            
            if success:
                resolution_tx = resolution_data.get('transaction')
                log.info(f"✅ Game resolved on contract: {bj.contract_game_id}")
                log.info(f"✅ Resolution transaction: {resolution_tx}")
                processed = True
                # Calculate expected payout for logging
                if game.won:
                    expected_payout = float(bj.bet) * (payout_multiplier / 100.0)
                    log.info(f"✅ Expected payout: {expected_payout} SOL")
                
            else:
                log.error(f"❌ Failed to resolve contract game: {error}")
                # Don't fail the request - game state should still be updated
                
        except Exception as e:
            error = str(e)
            log.error(f"Error resolving contract game: {error}")
            # Don't return error here - game state should still be returned
        
        # Mark payout as processed based on result - be more conservative
        if processed:
            bj.payout_processed = True
            log.info(f"✅ DEBUG: Marked payout as successfully processed for game {bj.id}")
            bj.save()
        elif error:
            # Check for permanent errors that shouldn't be retried
            permanent_errors = [
                "already resolved", "game not found", "game not active",
                "unauthorized", "invalid signature", "signature expired"
            ]
            is_permanent = any(perm_err in error.lower() for perm_err in permanent_errors)

            if is_permanent:
                bj.payout_processed = True
                log.warning(f"⚠️ DEBUG: Marked payout as processed due to permanent error for game {bj.id}: {error}")
                bj.save()
            else:
                # Transient error - will retry on next request (don't save payout_processed=True)
                log.error(f"🔄 DEBUG: Payout will retry for game {bj.id} due to transient error: {error}")
                # Don't save payout_processed yet - allow retries for transient errors
        else:
            # No error but not processed - this shouldn't happen, log and retry
            log.warning(f"⚠️ DEBUG: Unexpected state - no error but not processed for game {bj.id}")
            # Don't mark as processed - allow retry

    log.info(f"Game ID: {bj.id} - Action: {action}")
    dealer_str = ", ".join(str(card) for card in game.dealer_hand)
    player_str = ", ".join(str(card) for card in game.player_hand)
    log.info("Dealer hand: " + dealer_str)
    log.info("Player hand: " + player_str)

    return Response({
        "status": 200, "game_id": bj.id, 
        "state": game.game_state_showing()
    })


# Authentication endpoints
@api_view(["POST"])
@permission_classes([AllowAny])
def register(request):
    """
    Register a new user account.
    Requires: username, email, password
    Returns: user info and auth token
    """
    username = request.data.get("username")
    email = request.data.get("email")
    password = request.data.get("password")

    # Validate input
    if not all([username, email, password]):
        return Response({
            "status": 400,
            "error": "Username, email, and password are required."
        }, status=status.HTTP_400_BAD_REQUEST)

    # Check if username already exists
    if User.objects.filter(username=username).exists():
        return Response({
            "status": 400,
            "error": "Username already exists."
        }, status=status.HTTP_400_BAD_REQUEST)

    # Check if email already exists
    if User.objects.filter(email=email).exists():
        return Response({
            "status": 400,
            "error": "Email already exists."
        }, status=status.HTTP_400_BAD_REQUEST)

    try:
        # Create user
        user = User.objects.create_user(
            username=username,
            email=email,
            password=password
        )
        user.save()

        profile = UserProfile.objects.create(
            user=user,
            solana_wallet=None  # New users don't have wallets linked yet
        )
        profile.save()

        # Create token
        token, created = Token.objects.get_or_create(user=user)
        if not created:
            raise ValueError("Cannot create token for user")

        return Response({
            "status": 200,
            "message": "User created successfully",
            "user": {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "date_joined": user.date_joined,
                "last_login": user.last_login,
                "wallet_address": None,  # New users don't have personal wallets linked yet
                "gaming_wallet": profile.gaming_wallet_address,  # Gaming wallet auto-created
                "gaming_balance": 0.0  # New gaming wallets start with 0 balance
            },
            "token": token.key
        }, status=status.HTTP_201_CREATED)

    except Exception as e:
        logging.error(f"Error creating user: {e}")
        return Response({
            "status": 500,
            "error": "Failed to create user account."
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@csrf_exempt
@api_view(["POST"])
@permission_classes([AllowAny])
def login(request):
    """
    Login with username/password.
    Requires: username, password
    Returns: user info and auth token
    """
    log.info("🔥 LOGIN FUNCTION CALLED 🔥")
    log.info(f"🔍 Login request data: {request.data}")
    username = request.data.get("username")
    password = request.data.get("password")
    log.info(f"🔍 Login credentials: username={username}, password={'*' * len(password) if password else None}")

    if not all([username, password]):
        log.info("❌ Login failed: Missing username or password")
        return Response({
            "status": 400,
            "error": "Username and password are required."
        }, status=status.HTTP_400_BAD_REQUEST)

    # Authenticate user
    user = authenticate(username=username, password=password)
    log.info(f"🔍 Authentication result: user={user}, active={user.is_active if user else None}")

    if user is not None:
        if user.is_active:
            # Create or get token
            token, created = Token.objects.get_or_create(user=user)

            # Get user profile if it exists
            try:
                user_profile = UserProfile.objects.get(user=user)
                wallet_address = user_profile.solana_wallet
                gaming_wallet = user_profile.gaming_wallet_address
                gaming_balance = user_profile.gaming_wallet_balance
                log.info(f"🔍 Login - Found user profile for {user.username}, wallet: {wallet_address}, gaming wallet: {gaming_wallet}")
            except UserProfile.DoesNotExist:
                wallet_address = None
                gaming_wallet = None
                gaming_balance = 0.0
                log.info(f"🔍 Login - No user profile found for {user.username}")

            return Response({
                "status": 200,
                "message": "Login successful",
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                    "date_joined": user.date_joined,
                    "last_login": user.last_login,
                    "wallet_address": wallet_address,  # User's personal wallet
                    "gaming_wallet": gaming_wallet,  # System gaming wallet
                    "gaming_balance": gaming_balance  # Gaming wallet balance
                },
                "token": token.key
            })
        else:
            log.info(f"❌ Login failed: Account disabled for {username}")
            return Response({
                "status": 400,
                "error": "Account is disabled."
            }, status=status.HTTP_400_BAD_REQUEST)
    else:
        log.info(f"❌ Login failed: Invalid credentials for {username}")
        return Response({
            "status": 400,
            "error": "Invalid username or password."
        }, status=status.HTTP_400_BAD_REQUEST)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout(request):
    """
    Logout current user by deleting their token.
    Requires: Authorization header with valid token
    """
    try:
        # Delete the user's token
        request.user.auth_token.delete()
        return Response({
            "status": 200,
            "message": "Logout successful"
        })
    except Exception as e:
        logging.error(f"Error during logout: {e}")
        return Response({
            "status": 500,
            "error": "Failed to logout."
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["GET"])
@permission_classes([AllowAny])  # We handle auth manually with helper
def user_profile(request):
    """
    Get current user's profile information including gaming wallet.
    All UserProfiles now have backing Users (including wallet-only users).
    Requires: Authorization header with valid token
    """
    user_prof, user, error_response = get_profile_from_token(request)

    if error_response:
        return error_response

    # Ensure gaming wallet exists for this profile
    if not hasattr(user_prof, 'subwallet') or not user_prof.subwallet:
        try:
            from .models import Subwallet
            Subwallet.create_for_profile(user_prof)
        except Exception as e:
            log.error(f"Failed to ensure gaming wallet for profile {user_prof.id}: {e}")

    return Response({
        "status": 200,
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "date_joined": user.date_joined,
            "last_login": user.last_login,
            "wallet_address": user_prof.solana_wallet,  # User's personal wallet
            "gaming_wallet": user_prof.gaming_wallet_address,  # System gaming wallet
            "gaming_balance": user_prof.gaming_wallet_balance  # Gaming wallet balance
        }
    })


@csrf_exempt
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def link_wallet(request):
    """
    Link a wallet address to the current user account.
    Requires: wallet_address
    """
    user = request.user
    wallet_address = request.data.get("wallet_address")
    log.info(f"Auto-linking User {user.username} with wallet {wallet_address}")

    if not wallet_address:
        return Response({
            "status": 400,
            "error": "Wallet address is required."
        }, status=status.HTTP_400_BAD_REQUEST)

    try:
        # Check if this wallet is already linked to another user
        existing_profile = UserProfile.objects.filter(solana_wallet=wallet_address).exclude(user=request.user).first()

        if existing_profile and existing_profile.user:
            # Check if the existing user is an anonymous wallet-only user
            if existing_profile.is_anon:
                log.info(f"Found anonymous wallet user {existing_profile.user.username}, merging into {request.user.username}")

                # Merge the anonymous account into the current user
                success, message = merge_user_accounts(request.user, existing_profile.user)

                if not success:
                    return Response({
                        "status": 500,
                        "error": f"Failed to merge accounts: {message}"
                    }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

                # Get or create user profile for current user
                user_profile, created = UserProfile.objects.get_or_create(
                    user=request.user,
                    defaults={'solana_wallet': wallet_address}
                )

                if not created and user_profile.solana_wallet != wallet_address:
                    user_profile.solana_wallet = wallet_address
                    user_profile.save()

                return Response({
                    "status": 200,
                    "message": f"Wallet {wallet_address} linked to user {request.user.username}. Anonymous account merged.",
                    "user_id": request.user.id,
                    "wallet_address": wallet_address,
                    "merged": True
                })
            else:
                # Non-anonymous user already has this wallet - return conflict
                return Response({
                    "status": 409,
                    "error": f"Wallet {wallet_address} is already linked to another registered account",
                    "linked_to_user": existing_profile.user.username
                }, status=status.HTTP_409_CONFLICT)

        # No existing profile or no conflict - proceed with normal linking
        user_profile, created = UserProfile.objects.get_or_create(
            user=request.user,
            defaults={'solana_wallet': wallet_address}
        )

        # If profile exists but wallet is different, update it
        if not created and user_profile.solana_wallet != wallet_address:
            user_profile.solana_wallet = wallet_address
        user_profile.save()

        return Response({
            "status": 200,
            "message": f"Wallet {wallet_address} linked to user {request.user.username}",
            "user_id": request.user.id,
            "wallet_address": wallet_address,
            "profile_created": created,
            "merged": False
        })

    except Exception as e:
        logging.error(f"Error linking wallet: {e}")
        return Response({
            "status": 500,
            "error": "Failed to link wallet address."
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["POST"])
@permission_classes([AllowAny])
def wallet_login(request):
    """
    Authenticate a user with their wallet address only.
    Creates a UserProfile without requiring a User account.
    Requires: wallet_address
    """
    wallet_address = request.data.get("wallet_address")
    log.info(f"Logging in with wallet address: {wallet_address}")

    if not wallet_address:
        log.warning("Failed to login using wallet address: No wallet address provided")
        return Response({
            "status": 400,
            "error": "Wallet address is required."
        }, status=status.HTTP_400_BAD_REQUEST)

    try:
        # Check if a user profile exists with this wallet address
        try:
            user_profile = UserProfile.objects.get(solana_wallet=wallet_address)
            user = user_profile.user
            log.info(f"Found existing UserProfile for wallet {wallet_address}")

        except UserProfile.DoesNotExist:
            log.info(f"Creating new User and UserProfile for wallet {wallet_address}")
            # Create a user account for this wallet
            username = f"wallet_{wallet_address[:8]}"

            # Ensure username is unique
            counter = 1
            base_username = username
            while User.objects.filter(username=username).exists():
                username = f"{base_username}_{counter}"
                counter += 1

            # Create user account
            user = User.objects.create_user(
                username=username,
                email=f"{username}@wallet.local",
                password=generate_random_password()
            )

            # Create user profile linked to the new user
            user_profile = UserProfile.objects.create(
                user=user,
                solana_wallet=wallet_address,
                is_anon=True  # Mark as anonymous wallet-only user
            )

        # Get or create token
        token, created = Token.objects.get_or_create(user=user)

        return Response({
            "status": 200,
            "message": "Wallet authentication successful",
            "user": {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "wallet_address": wallet_address,  # User's personal wallet
                "gaming_wallet": user_profile.gaming_wallet_address,  # System gaming wallet
                "gaming_balance": user_profile.gaming_wallet_balance,  # Gaming wallet balance
                "date_joined": user.date_joined,
                "last_login": user.last_login,
            },
            "token": token.key
        })

    except Exception as e:
        logging.error(f"Error in wallet authentication: {e}")
        return Response({
            "status": 500,
            "error": "Wallet authentication failed."
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["GET"])
@permission_classes([AllowAny])
def gaming_wallet_balance(request):
    """
    Get current user's gaming wallet balance.
    Requires: Authorization header with valid token
    """
    user_prof, user, error_response = get_profile_from_token(request)

    if error_response:
        return error_response

    try:
        # Ensure gaming wallet exists
        if not hasattr(user_prof, 'subwallet') or not user_prof.subwallet:
            from .models import Subwallet
            Subwallet.create_for_profile(user_prof)

        subwallet = user_prof.subwallet

        # Get live balance from blockchain
        from .wallet import SubwalletManager
        balance_lamports = SubwalletManager.get_balance(subwallet)
        balance_sol = balance_lamports / 1_000_000_000  # Convert to SOL

        # Update cached balance
        from django.utils import timezone
        subwallet.cached_balance = balance_sol
        subwallet.balance_updated_at = timezone.now()
        subwallet.save()

        return Response({
            "status": 200,
            "balance_lamports": balance_lamports,
            "balance_sol": balance_sol,
            "gaming_wallet": subwallet.solana_address,
            "last_updated": subwallet.balance_updated_at
        })
    except Exception as e:
        log.error(f"Error getting gaming wallet balance: {e}")
        return Response({
            "status": 500,
            "error": "Failed to get gaming wallet balance"
        })


@api_view(["POST"])
@permission_classes([AllowAny])
def verify_transfer_to_gaming_wallet(request):
    """
    Verify that SOL was transferred from user's personal wallet to their gaming wallet.
    Requires: transaction_signature, amount
    """
    user_prof, user, error_response = get_profile_from_token(request)

    if error_response:
        return error_response

    transaction_signature = request.data.get("transaction_signature")
    expected_amount = request.data.get("amount")  # in SOL

    if not transaction_signature or not expected_amount:
        return Response({
            "status": 400,
            "error": "Transaction signature and amount are required"
        })

    try:
        subwallet = user_prof.subwallet

        # Verify the transaction using the game contract
        if game_contract:
            is_valid = game_contract.verify_game_transaction(
                transaction_signature, 
                expected_amount, 
                subwallet.solana_address  # Verify it was sent to gaming wallet
            )

            if is_valid:
                # Refresh gaming wallet balance
                from .wallet import SubwalletManager
                balance_lamports = SubwalletManager.get_balance(subwallet)
                balance_sol = balance_lamports / 1_000_000_000

                # Update cached balance
                from django.utils import timezone
                subwallet.cached_balance = balance_sol
                subwallet.balance_updated_at = timezone.now()
                subwallet.save()

                return Response({
                    "status": 200,
                    "message": "Transfer verified successfully",
                    "gaming_wallet": subwallet.solana_address,
                    "new_balance_sol": balance_sol
                })
            else:
                return Response({
                    "status": 400,
                    "error": "Transaction verification failed"
                })
        else:
            return Response({
                "status": 500,
                "error": "Game contract not available for verification"
            })
    except Exception as e:
        log.error(f"Error verifying transfer to gaming wallet: {e}")
        return Response({
            "status": 500,
            "error": "Transfer verification failed"
        })


@api_view(["GET"])
@permission_classes([AllowAny])
def gaming_wallet_info(request):
    """
    Get gaming wallet information for the current user.
    Requires: Authorization header with valid token
    """
    user_prof, user, error_response = get_profile_from_token(request)

    if error_response:
        return error_response

    try:
        # Ensure gaming wallet exists
        if not hasattr(user_prof, 'subwallet') or not user_prof.subwallet:
            from .models import Subwallet
            Subwallet.create_for_profile(user_prof)

        subwallet = user_prof.subwallet

        return Response({
            "status": 200,
            "gaming_wallet": {
                "address": subwallet.solana_address,
                "cached_balance_sol": float(subwallet.cached_balance),
                "created_at": subwallet.created_at,
                "last_transaction": subwallet.last_transaction,
                "balance_updated_at": subwallet.balance_updated_at
            }
        })
    except Exception as e:
        log.error(f"Error getting gaming wallet info: {e}")
        return Response({
            "status": 500,
            "error": "Failed to get gaming wallet information"
        })


@api_view(["POST"])
@permission_classes([AllowAny])
def cash_out_from_gaming_wallet(request):
    """
    Cash out SOL from user's gaming wallet to their linked personal wallet.
    Requires: amount (in SOL), destination_wallet (optional - uses linked wallet if not provided)
    """
    user_prof, _, error_response = get_profile_from_token(request)

    if error_response:
        return error_response

    # Check if user has a gaming wallet
    if not hasattr(user_prof, 'subwallet') or not user_prof.subwallet:
        return Response({
            "status": 400,
            "error": "No gaming wallet found for user"
        })

    amount = request.data.get("amount")
    destination_wallet = request.data.get("destination_wallet")

    # Validate amount
    if not amount:
        return Response({
            "status": 400,
            "error": "Amount is required"
        })

    try:
        amount = float(amount)
    except (ValueError, TypeError):
        return Response({
            "status": 400,
            "error": "Invalid amount format"
        })

    if amount <= 0:
        return Response({
            "status": 400,
            "error": "Amount must be greater than 0"
        })

    # Use linked wallet if no destination provided
    if not destination_wallet:
        if not user_prof.wallet_address:
            return Response({
                "status": 400,
                "error": "No destination wallet provided and no linked wallet found"
            })
        destination_wallet = user_prof.wallet_address

    try:
        from .wallet import SubwalletManager
        from decimal import Decimal
        import logging as log

        subwallet = user_prof.subwallet
        log.info(f"Cash out request from user {user_prof.id}, subwallet {subwallet.id if subwallet else 'None'}")

        # Check gaming wallet balance
        current_balance_lamports = SubwalletManager.get_balance(subwallet)
        current_balance_sol = current_balance_lamports / 1_000_000_000

        log.info(f"Cash out request: {amount} SOL from gaming wallet with balance {current_balance_sol} SOL")

        if current_balance_sol < amount:
            return Response({
                "status": 400,
                "error": f"Insufficient balance. Current balance: {current_balance_sol:.9f} SOL"
            })

        # Convert SOL to lamports for transfer
        amount_lamports = int(amount * 1_000_000_000)

        # Reserve some lamports for transaction fee (0.000005 SOL = 5000 lamports)
        if current_balance_lamports < amount_lamports + 5000:
            return Response({
                "status": 400,
                "error": f"Insufficient balance to cover amount + transaction fees. Need at least {(amount_lamports + 5000) / 1_000_000_000:.9f} SOL"
            })

        # Perform the transfer
        log.info(f"Transferring {amount_lamports} lamports from gaming wallet to {destination_wallet}")

        success, result = SubwalletManager.transfer_from_subwallet(
            subwallet,
            destination_wallet,
            amount_lamports
        )

        if success:
            # Update cached balance
            new_balance_lamports = SubwalletManager.get_balance(subwallet)
            new_balance_sol = new_balance_lamports / 1_000_000_000

            subwallet.cached_balance = Decimal(str(new_balance_sol))
            from django.utils import timezone
            subwallet.balance_updated_at = timezone.now()
            subwallet.save()

            log.info(f"✅ Cash out successful: {amount} SOL sent to {destination_wallet}")

            return Response({
                "status": 200,
                "message": f"Successfully cashed out {amount} SOL",
                "amount_sol": amount,
                "destination_wallet": destination_wallet,
                "new_gaming_balance_sol": float(new_balance_sol),
                "transaction_result": str(result)
            })
        else:
            log.error(f"❌ Cash out failed: {result}")
            return Response({
                "status": 500,
                "error": f"Transfer failed: {result}"
            })

    except Exception as e:
        log.error(f"Error during cash out: {e}")
        return Response({
            "status": 500,
            "error": "Cash out failed due to internal error"
        })
