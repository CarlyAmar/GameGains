rt# GameGains Account Balances and Fund Flows

This document provides a comprehensive overview of all accounts in the GameGains system, their current balances, purposes, and how funds flow between them.

## Fund Reservation Architecture

**💡 KEY CONCEPT**: GameGains uses **fund reservation** to guarantee atomic game payouts

**Why Fund Reservation?**
- **Guaranteed Payouts**: Winners can always be paid immediately
- **Atomic Transactions**: No risk of partial payment failures
- **Risk Management**: System can't create games it can't afford to pay
- **Player Protection**: Funds are cryptographically locked for each game

**How It Works:**
1. Player bets from their gaming wallet
2. Server **reserves** house's potential liability upfront
3. Game session holds **total maximum payout** (player bet + house liability)
4. Game resolution is instant and guaranteed - funds are already locked

**Note**: This differs from traditional casinos that rely on operational liquidity. Our blockchain approach pre-locks funds for mathematical certainty.

## Account Overview

### 1. Consolidated House Account (Treasury + Server) 🏛️🖥️
- **Address**: `EeSDkFN4G8Rjn1vdg8JvJj7ybNvUW47amSt6uJgPZfrr`
- **Current Balance**: *Need to check current balance*
- **Status**: ⚠️ **NEEDS VERIFICATION**
- **Purpose** (Consolidated Functions):
  - **Treasury Functions**: Receives house winnings, stores platform profits
  - **Server Operations**: Handles fund reservation, transaction fees, account creation
  - **Fund Reservation**: Locks house liability for each game (ensuring guaranteed payouts)
  - **Transaction Fees**: Pays all blockchain transaction costs for contract operations
  - **Account Creation**: Creates gaming wallet accounts when needed
- **Required Balance**: At least `1.5x` of maximum concurrent bet volume + operational buffer
  - For `0.1 SOL` bets: Need `0.15 SOL` reserve + fees per game
  - For multiple games: `0.15 SOL × concurrent_games + 0.5 SOL operational buffer`
  - **Advantage**: No fund transfers needed between treasury and server operations

### 2. Smart Contract Program 📜
- **Address**: `3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1`
- **Current Balance**: `7.401141440 SOL` (7,401,141,440 lamports)
- **Status**: ✅ **HEALTHY**
- **Purpose**:
  - Executable smart contract code
  - Immutable program logic
  - Manages game sessions and payouts

### 3. Game State PDA 🎮
- **Address**: `7fSse96k5vGeuNABgYHNHxaoxNcfZhBBUiX3x26fpQUu`
- **Current Balance**: `0.009305520 SOL` (9,305,520 lamports)
- **Status**: ✅ **NORMAL**
- **Purpose**:
  - Stores global game configuration
  - Maintains authorized server list
  - Contract initialization data

### 4. Game Session PDAs (Per Game) 🃏
- **Address Pattern**: Derived from `["game_session", game_id]`
- **Lifecycle**: Created per game, funded during game creation
- **Fund Locking Mechanism**:
  - **Game Creation**: Player bet + Server liability reserve = **Guaranteed maximum payout**
  - **Atomic Resolution**: Pre-locked funds ensure instant, guaranteed payouts
  - **No Payment Risk**: Winner can always be paid (funds already escrowed)
  - **Game Resolution**: Locked funds distributed to player (win) or treasury (loss)

### 5. Player Gaming Wallets (Subwallets) 👤
- **Management**: System-controlled wallets for each user
- **Purpose**:
  - Isolated gaming funds
  - Transaction signing for games
  - Separate from user's main wallet
- **Funding**: Users transfer SOL from personal wallets

## Fund Flow Patterns

### 🎯 Game Creation Flow (Fund Reservation)

```mermaid
graph TD
    A[Player Gaming Wallet] -->|Bet Amount| B[Game Session PDA]
    C[Consolidated House Account] -->|House Liability Reserve| B
    C -->|Transaction Fees| D[Solana Network]

    B -->|Locked Funds| E[Bet + Reserve = Guaranteed Payout Pool]
    E -->|Game Complete| F{Player Wins?}
    F -->|Yes| G[Player Gets Full Payout]
    F -->|No| H[House Keeps Player Bet + Recovers Reserve]
```

**Example for 0.1 SOL bet (2.5x max payout)**:
- Player Gaming Wallet → Game Session: `0.1 SOL` (player's bet)
- Consolidated House Account → Game Session: `0.15 SOL` (house liability reserve)
- **Total Locked in Game Session**: `0.25 SOL` (guaranteed available for winner)
- **Key Point**: House doesn't risk losing their reserve - it's returned if house wins

### 🎲 Game Resolution Flow (Player Wins)

```mermaid
graph TD
    A[Game Session PDA] -->|Full Payout 0.25 SOL| B[Player Gaming Wallet]
    C[Consolidated House Account] -->|Transaction Fees| D[Solana Network]

    E[Result: Player gets 2.5x bet]
```

**Example**: Player bet 0.1 SOL, wins → Gets 0.25 SOL total payout

### 🏠 Game Resolution Flow (House Wins)

```mermaid
graph TD
    A[Game Session PDA] -->|Player Bet 0.1 SOL| B[Consolidated House Account]
    A -->|House Reserve 0.15 SOL| B
    B -->|Transaction Fees| C[Solana Network]

    D[Result: House keeps player bet + recovers reserve]
```

**Example**: Player bet 0.1 SOL, loses → House gets 0.1 SOL profit, recovers 0.15 SOL reserve

### 💰 Double Down Flow

```mermaid
graph TD
    A[Player Gaming Wallet] -->|Additional Bet| B[Game Session PDA]
    B -->|Updated Total Bet × 2| C[New Game Session Balance]
    D[Server Account] -->|Transaction Fees| E[Solana Network]
```

## Balance Requirements Analysis

### Current Server Capacity

| Bet Size (SOL) | Max Payout (SOL) | Server Funding Required (SOL) | Can Server Fund? |
|----------------|-------------------|-------------------------------|------------------|
| 0.01 | 0.025 | 0.015 | ✅ Yes |
| 0.05 | 0.125 | 0.075 | ❌ No (needs +0.030 SOL) |
| 0.10 | 0.250 | 0.150 | ❌ No (needs +0.105 SOL) |
| 0.20 | 0.500 | 0.300 | ❌ No (needs +0.255 SOL) |

### Fund Reservation Formula

For any bet with maximum payout multiplier of 2.5x:
- **House Liability Reserve Required** = `(Bet × 2.5) - Bet = Bet × 1.5`
- **Plus Transaction Fees** ≈ `0.005 SOL` per game
- **Total Server Reserve Need** = `Bet × 1.5 + 0.005 SOL`

**Important**: The house reserve is **not at risk** - it's returned if the house wins. Only the player's bet changes ownership.

## Account Types and Ownership

### System-Controlled Accounts
1. **Consolidated House Account** - Controlled by backend server keypair (treasury + server functions)
2. **Game Session PDAs** - Controlled by smart contract
3. **Game State PDA** - Controlled by smart contract

### User-Controlled Accounts
1. **Personal Wallets** - User's main Solana wallet (Phantom, etc.)
2. **Gaming Wallets (Subwallets)** - System-generated but user-funded

### Program Accounts
1. **Smart Contract Program** - Immutable, deployed contract code

## Critical Issues and Recommendations

### 🚨 Immediate Action Required

1. **Fund Consolidated House Account for Reserve Capacity**:
   ```bash
   # House account needs liquidity to temporarily reserve liability
   # Not at risk of loss - reserves are returned when house wins
   # Recommended: Ensure account has at least 1.0 SOL for reserve capacity
   ```

2. **Current Error Fix**:
   - Error occurs when trying to reserve liability for game session
   - Account has `49,855,000 lamports` but needs `155,000,000 lamports` for reserve
   - **Solution**: Add `~0.11 SOL` to consolidated house account immediately
   - **Note**: This is operational liquidity, not funds at risk
   - **Advantage**: Single account handles both treasury and operations

### 📋 Long-term Recommendations

1. **House Account Balance Monitoring**:
   - Implement alerts when account balance < 0.5 SOL (reserve capacity)
   - Monitor both treasury (profits) and operational (reserves) needs

2. **Dynamic Reserve Management**:
   - Consider reducing max payout multiplier if reserve capacity low
   - Implement concurrent game limits based on available reserve capacity

3. **Simplified Treasury Management**:
   - Single account eliminates treasury ↔ server transfer complexity
   - All house winnings accumulate directly in operational account
   - Reserve capacity automatically grows with platform success

4. **Bet Size Limits Based on Reserve Capacity**:
   - Current account can only reserve for bets up to ~0.033 SOL
   - Implement dynamic bet limits based on available reserve capacity
   - **Note**: Account never loses these reserves - they're always returned
   - **Advantage**: Simplified accounting with single house account

## Environment Variables

```bash
GAMEGAINS_SERVER_PUBKEY=EeSDkFN4G8Rjn1vdg8JvJj7ybNvUW47amSt6uJgPZfrr
GAMEGAINS_TREASURY_WALLET=EeSDkFN4G8Rjn1vdg8JvJj7ybNvUW47amSt6uJgPZfrr  # Same as server (consolidated)
GAMEGAINS_SERVER_KEY=[private_key_array]  # Consolidated house account keypair
```

## Security Considerations

### Fund Security
- Consolidated house account has signing capability (necessary for reserves and operations)
- Single account should be secured with multisig or hardware wallet
- Game session PDAs are controlled by contract logic only

### Risk Mitigation
- Consolidated account holds both operational liquidity and platform profits
- Simplified security model - one critical account to secure
- Regular balance monitoring and alerting for single account

## Monitoring and Maintenance

### Daily Checks
- [ ] Consolidated house account balance > 0.5 SOL (reserve capacity)
- [ ] No failed game creations due to insufficient reserve capacity
- [ ] Game session PDAs properly cleaned up after resolution

### Weekly Analysis
- [ ] Review fund flows and profit accumulation
- [ ] Analyze reserve capacity usage patterns
- [ ] Check for any stuck funds in game sessions

### Emergency Procedures
1. **House Account Low**: Add funds for reserve capacity immediately
2. **Stuck Game Sessions**: Manual resolution or fund recovery
3. **Contract Upgrade**: Coordinate fund migration if needed

## Technical Implementation Notes

### Fund Reservation Logic
Located in `solana_contract.py:576-636`:
- Calculates house liability reserve: `(bet_amount * max_payout_multiplier) / 100 - bet_amount`
- Temporarily transfers reserve from server to game session PDA (escrowed)
- Includes 5M lamport buffer for transaction fees
- **Key**: Reserve is returned to server if house wins (not lost)

### Reserve Capacity Checking
Server balance check in `solana_contract.py:590-595`:
```python
server_balance = self.connection.get_balance(self.server_keypair.pubkey()).value
required_reserve = liability_amount + 5_000_000  # Add buffer for transaction fees

if server_balance < required_reserve:
    return False, f"Server insufficient reserve capacity: have {server_balance}, need {required_reserve}"
```

---

**Last Updated**: Updated for consolidated house account architecture (treasury + server merged)
**Action Required**: Fund consolidated house account with at least 0.11 SOL immediately to provide liability reserve capacity
