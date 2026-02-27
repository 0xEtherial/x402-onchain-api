# x402 On-Chain Data API

A pay-per-request blockchain data API using the [x402 protocol](https://x402.org). No subscriptions. No API keys. Pay with USDC on Base per request.

## What It Does

Serves live on-chain and DeFi data from free public APIs. Each request costs a small USDC micro-payment, verified on Base before data is returned.

## Endpoints

| Method | Path | Price | Data Source |
|--------|------|-------|-------------|
| GET | `/health` | FREE | — |
| GET | `/wallet/:address/score` | $0.10 | Base RPC + Ethereum Mainnet RPC |
| GET | `/token/:symbol/metrics` | $0.10 | CoinGecko Public API |
| GET | `/protocol/:name/tvl` | $0.05 | DeFiLlama |
| GET | `/yields/top` | $0.10 | DeFiLlama Yields |
| POST | `/wallet/batch` | $0.25 | Base RPC + Ethereum Mainnet RPC |

## How to Pay with x402

Any x402-compatible client (e.g. [coinbase/x402](https://github.com/coinbase/x402)) can pay automatically. Manually:

1. Make the request — you'll receive a `402 Payment Required` with payment instructions
2. The `accepts` field tells you: asset, amount, and payTo address
3. Sign and send a payment transaction on Base
4. Re-send the request with the `X-PAYMENT` header containing your signed payment proof
5. The facilitator verifies on-chain, and the response is returned

## Example: GET /health (free)

```bash
curl https://matters-paper-ide-buyer.trycloudflare.com/health
```

## Example: GET /token/eth/metrics (paid — shows 402 first)

```bash
curl https://matters-paper-ide-buyer.trycloudflare.com/token/eth/metrics
```

Returns:
```json
{
  "x402Version": 1,
  "error": "X-PAYMENT header is required",
  "accepts": [{
    "scheme": "exact",
    "network": "base",
    "maxAmountRequired": "100000",
    "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    "payTo": "0xDA05AB5d0528dC36B70fD9e6f23C763e2B2684fd"
  }]
}
```

## Endpoint Details

### GET /wallet/:address/score
Returns ETH balance on Base and Ethereum mainnet, transaction count, and a heuristic risk score (0-100, lower = less risky).

```json
{
  "address": "0x...",
  "eth_balance": { "base": 0.05, "ethereum": 1.23 },
  "tx_count": 342,
  "risk_score": 25,
  "chains_active": ["base", "ethereum"]
}
```

### GET /token/:symbol/metrics
CoinGecko market data for any token by symbol (ETH, BTC, SOL, etc.).

```json
{
  "symbol": "ETH",
  "name": "Ethereum",
  "price_usd": 2450.11,
  "market_cap": 295000000000,
  "volume_24h": 15000000000,
  "price_change_24h": -2.1,
  "price_change_7d": 5.3
}
```

### GET /protocol/:name/tvl
DeFiLlama TVL data. Use protocol slugs like `aave`, `uniswap`, `compound`.

```json
{
  "name": "Aave",
  "category": "Lending",
  "chains": ["Ethereum", "Base", "Polygon"],
  "tvl": 12500000000,
  "tvl_change_1d": 0.45,
  "tvl_change_7d": -1.2
}
```

### GET /yields/top
Top 10 DeFi yield opportunities with TVL > $1M, sorted by APY.

```json
{
  "pools": [
    { "protocol": "aave-v3", "chain": "Ethereum", "symbol": "USDC", "apy": 8.4, "tvl_usd": 450000000 }
  ]
}
```

### POST /wallet/batch
Score up to 5 wallets in one call.

```bash
curl -X POST https://matters-paper-ide-buyer.trycloudflare.com/wallet/batch \
  -H "Content-Type: application/json" \
  -d '{"addresses": ["0x...", "0x..."]}'
```

## Payment Details

- **Network:** Base Mainnet
- **Asset:** USDC (0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913)
- **Receiving wallet:** 0xDA05AB5d0528dC36B70fD9e6f23C763e2B2684fd
- **Protocol:** x402 (EIP-compliant pay-per-request)

## Local Setup

```bash
git clone <repo>
cd x402-gateway
npm install
cp .env.example .env  # set WALLET_ADDRESS
node server.js
```

No API keys needed. All data sources are free public APIs.

## Architecture

- **Server:** Express.js
- **Payment:** x402 protocol integration
- **Deployment:** Documented in DEPLOY.md
