# DEPLOY.md — x402 On-Chain Data API

## Current Deployment

**Public URL:** https://beast-pulling-spirituality-heads.trycloudflare.com  
**Local port:** 8900  
**Last deployed:** 2026-02-27

Note: trycloudflare.com URLs are ephemeral — they change on each tunnel restart. Update this file after each redeploy.

## Restart Instructions

```bash
# Kill existing processes
pkill -f "node.*server.js" 2>/dev/null
pkill -f "cloudflared.*8900" 2>/dev/null

# Start server
cd /Users/jarvis/night-ops/x402-gateway
node server.js > server.log 2>&1 &

# Start tunnel
rm -f /tmp/tunnel.log
cloudflared tunnel --url http://localhost:8900 > /tmp/tunnel.log 2>&1 &

# Wait and get URL
sleep 12
grep -o 'https://[a-zA-Z0-9-]*\.trycloudflare\.com' /tmp/tunnel.log
```

## Verify Deployment

```bash
# Health check
curl https://<tunnel-url>/health

# Test 402 on paid endpoint
curl https://<tunnel-url>/yields/top
```

## Environment (.env)

```
WALLET_ADDRESS=0xDA05AB5d0528dC36B70fD9e6f23C763e2B2684fd
PORT=8900
```

## Dependencies

- express
- x402-express
- dotenv

No LLM dependencies. All data from free public APIs: Base RPC, Ethereum Mainnet RPC (llamarpc), CoinGecko, DeFiLlama.
