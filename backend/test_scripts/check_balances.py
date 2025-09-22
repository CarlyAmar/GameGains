#!/usr/bin/env python3
"""
Check all account balances in the GameGains system
"""
import os
import sys

# Add the gamegains directory to Python path
sys.path.append('/gamegains/gamegains')

import django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
django.setup()

from core.solana_contract import get_contract
from solana.rpc.api import Client
from solders.pubkey import Pubkey
import logging

def lamports_to_sol(lamports):
    return lamports / 1_000_000_000

def check_all_balances():
    """Check balances of all key accounts in the system"""

    print("🏦 GameGains System Account Balances")
    print("=" * 50)

    try:
        # Initialize connection and contract
        connection = Client('https://api.devnet.solana.com')
        contract = get_contract()

        # Key addresses from environment
        server_pubkey = Pubkey.from_string(os.getenv('GAMEGAINS_SERVER_PUBKEY'))
        treasury_pubkey = Pubkey.from_string(os.getenv('GAMEGAINS_TREASURY_WALLET'))

        print(f"🔍 Checking balances...\n")

        # 1. Server Account (pays for pre-funding and transaction fees)
        try:
            server_balance = connection.get_balance(server_pubkey).value
            print(f"🖥️  Server Account")
            print(f"   Address: {server_pubkey}")
            print(f"   Balance: {lamports_to_sol(server_balance):.9f} SOL ({server_balance:,} lamports)")
            print(f"   Purpose: Pre-funds game sessions, pays transaction fees")
        except Exception as e:
            print(f"❌ Failed to get server balance: {e}")

        print()

        # 2. Treasury Account (receives house winnings)
        try:
            treasury_balance = connection.get_balance(treasury_pubkey).value
            print(f"🏛️  Treasury Account")
            print(f"   Address: {treasury_pubkey}")
            print(f"   Balance: {lamports_to_sol(treasury_balance):.9f} SOL ({treasury_balance:,} lamports)")
            print(f"   Purpose: Receives house winnings from lost games")
        except Exception as e:
            print(f"❌ Failed to get treasury balance: {e}")

        print()

        # 3. Program Account (smart contract)
        try:
            program_balance = connection.get_balance(contract.program_id).value
            print(f"📜 Smart Contract Program")
            print(f"   Address: {contract.program_id}")
            print(f"   Balance: {lamports_to_sol(program_balance):.9f} SOL ({program_balance:,} lamports)")
            print(f"   Purpose: Smart contract executable")
        except Exception as e:
            print(f"❌ Failed to get program balance: {e}")

        print()

        # 4. Game State PDA
        try:
            game_state_balance = connection.get_balance(contract.game_state_pda).value
            print(f"🎮 Game State PDA")
            print(f"   Address: {contract.game_state_pda}")
            print(f"   Balance: {lamports_to_sol(game_state_balance):.9f} SOL ({game_state_balance:,} lamports)")
            print(f"   Purpose: Stores global game state and configuration")
        except Exception as e:
            print(f"❌ Failed to get game state balance: {e}")

        print()

        # 5. Sample recent game sessions (if any exist)
        print("📊 Recent Game Sessions:")
        try:
            from core.models import BlackJack
            recent_games = BlackJack.objects.filter(contract_game_id__isnull=False).order_by('-id')[:3]

            if recent_games:
                for game in recent_games:
                    game_session_pda = contract._derive_game_session_pda(game.contract_game_id)
                    try:
                        session_balance = connection.get_balance(game_session_pda).value
                        print(f"   Game {game.id} (Contract ID: {game.contract_game_id[:16]}...)")
                        print(f"   PDA: {game_session_pda}")
                        print(f"   Balance: {lamports_to_sol(session_balance):.9f} SOL ({session_balance:,} lamports)")
                        print(f"   Original Bet: {game.bet} SOL, Finished: {game.finished}")
                        print()
                    except Exception as e:
                        print(f"   ❌ Failed to get balance for game {game.id}: {e}")
            else:
                print("   No recent games with contract IDs found")
        except Exception as e:
            print(f"❌ Failed to check recent games: {e}")

        print()

        # Balance analysis
        print("💡 Balance Analysis:")
        print("-" * 30)

        # Calculate funding requirements for different bet sizes
        bet_sizes = [0.01, 0.05, 0.1, 0.2]  # SOL
        max_payout_multiplier = 250  # 2.5x

        for bet_sol in bet_sizes:
            bet_lamports = int(bet_sol * 1_000_000_000)
            max_payout_lamports = (bet_lamports * max_payout_multiplier) // 100
            additional_funding_needed = max(0, max_payout_lamports - bet_lamports)

            print(f"💰 Bet: {bet_sol} SOL ({bet_lamports:,} lamports)")
            print(f"   Max Payout: {lamports_to_sol(max_payout_lamports):.9f} SOL ({max_payout_lamports:,} lamports)")
            print(f"   Server Funding Required: {lamports_to_sol(additional_funding_needed):.9f} SOL ({additional_funding_needed:,} lamports)")

            # Check if server can fund this
            if server_balance >= additional_funding_needed + 5_000_000:  # +5M for fees
                print(f"   ✅ Server can fund this bet size")
            else:
                needed = additional_funding_needed + 5_000_000 - server_balance
                print(f"   ❌ Server needs {lamports_to_sol(needed):.9f} SOL more ({needed:,} lamports)")
            print()

        # Recommendations
        print("🔧 Recommendations:")
        print("-" * 20)

        if server_balance < 200_000_000:  # Less than 0.2 SOL
            print("⚠️  Server balance is low. Consider funding the server account.")
            print(f"   Recommended: Add at least {lamports_to_sol(200_000_000 - server_balance):.3f} SOL")

        if treasury_balance == 0:
            print("💡 Treasury account is empty (normal for new deployments)")

        print(f"\n📝 Server account needs sufficient balance to pre-fund maximum payouts.")
        print(f"   For a {max_payout_multiplier/100}x payout system, server should have:")
        print(f"   - At least 0.25 SOL for 0.1 SOL bets")
        print(f"   - At least 1.0 SOL for 0.5 SOL bets")
        print(f"   - Plus extra for transaction fees (≈0.005 SOL per game)")

    except Exception as e:
        print(f"❌ Error checking balances: {e}")
        import traceback
        traceback.print_exc()

if __name__ == '__main__':
    check_all_balances()