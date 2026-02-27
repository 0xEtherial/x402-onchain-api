import "dotenv/config";
import fs from "fs";
import crypto from "crypto";
import express from "express";
import { paymentMiddleware } from "x402-express";

const app = express();
app.use(express.json());

const WALLET = process.env.WALLET_ADDRESS;
const PORT = process.env.PORT || 8900;


const LOG_FILE = "/Users/jarvis/night-ops/requests.log";

// Request logging middleware — runs BEFORE payment middleware
app.use((req, res, next) => {
  const ipHash = crypto.createHash("sha256").update(req.ip || "").digest("hex").slice(0, 8);
  res.on("finish", () => {
    const entry = JSON.stringify({
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ip_hash: ipHash,
    });
    fs.appendFile(LOG_FILE, entry + "\n", (err) => {
      if (err) console.error("[logger] write error:", err.message);
    });
  });
  next();
});

// x402 payment middleware — use wildcard patterns (not :param style)
app.use(
  paymentMiddleware(WALLET, {
    "GET /wallet/*/score": {
      price: "$0.10",
      network: "base",
      config: { description: "Wallet risk score — ETH balance, tx count, heuristic risk 0-100" },
    },
    "GET /token/*/metrics": {
      price: "$0.10",
      network: "base",
      config: { description: "Token market metrics — price, market cap, volume, 24h/7d change" },
    },
    "GET /protocol/*/tvl": {
      price: "$0.05",
      network: "base",
      config: { description: "DeFi protocol TVL — current TVL, changes, chains, category" },
    },
    "GET /yields/top": {
      price: "$0.10",
      network: "base",
      config: { description: "Top 10 DeFi yield opportunities — APY, TVL, protocol, chain" },
    },
    "POST /wallet/batch": {
      price: "$0.25",
      network: "base",
      config: { description: "Batch wallet scoring — up to 5 addresses in one call" },
    },
  })
);

// Helpers
async function rpcCall(url, method, params) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.result;
}

async function getWalletData(address) {
  const baseRpc = "https://mainnet.base.org";
  const ethRpc = "https://eth.llamarpc.com";

  const [baseBalHex, ethBalHex, txCountHex] = await Promise.all([
    rpcCall(baseRpc, "eth_getBalance", [address, "latest"]).catch(() => "0x0"),
    rpcCall(ethRpc, "eth_getBalance", [address, "latest"]).catch(() => "0x0"),
    rpcCall(ethRpc, "eth_getTransactionCount", [address, "latest"]).catch(() => "0x0"),
  ]);

  const baseEth = parseInt(baseBalHex, 16) / 1e18;
  const ethBal = parseInt(ethBalHex, 16) / 1e18;
  const txCount = parseInt(txCountHex, 16);

  const chainsActive = [];
  if (baseEth > 0) chainsActive.push("base");
  if (ethBal > 0) chainsActive.push("ethereum");

  // Risk heuristic: 0 = low risk, 100 = high risk
  let risk = 50;
  if (txCount >= 100) risk -= 25;
  else if (txCount >= 20) risk -= 15;
  else if (txCount < 10) risk += 20;
  if (txCount === 0) risk += 20;
  if (ethBal + baseEth > 1) risk -= 15;
  else if (ethBal + baseEth === 0) risk += 15;
  risk = Math.max(0, Math.min(100, risk));

  return {
    address,
    eth_balance: { base: parseFloat(baseEth.toFixed(6)), ethereum: parseFloat(ethBal.toFixed(6)) },
    tx_count: txCount,
    risk_score: risk,
    chains_active: chainsActive.length ? chainsActive : ["none"],
  };
}

// GET /health — FREE
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    endpoints: [
      { path: "/wallet/:address/score", method: "GET", price: "$0.10" },
      { path: "/token/:symbol/metrics", method: "GET", price: "$0.10" },
      { path: "/protocol/:name/tvl",    method: "GET", price: "$0.05" },
      { path: "/yields/top",            method: "GET", price: "$0.10" },
      { path: "/wallet/batch",          method: "POST", price: "$0.25" },
    ],
    payment: "USDC on Base",
    wallet: WALLET,
    protocol: "x402",
  });
});

// GET /wallet/:address/score — $0.10
app.get("/wallet/:address/score", async (req, res) => {
  const { address } = req.params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return res.status(400).json({ error: "Invalid Ethereum address" });
  }
  try {
    const result = await getWalletData(address);
    res.json(result);
  } catch (err) {
    console.error("[/wallet/score]", err.message);
    res.status(502).json({ error: "RPC fetch failed", detail: err.message });
  }
});

// GET /token/:symbol/metrics — $0.10
app.get("/token/:symbol/metrics", async (req, res) => {
  const { symbol } = req.params;
  try {
    const searchRes = await fetch(
      `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(symbol)}`
    );
    const searchData = await searchRes.json();
    const coin = searchData.coins?.[0];
    if (!coin) return res.status(404).json({ error: `Token '${symbol}' not found` });

    await new Promise((r) => setTimeout(r, 600));

    const mktRes = await fetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${coin.id}`
    );
    const mktData = await mktRes.json();
    const t = mktData?.[0];
    if (!t) return res.status(404).json({ error: "Market data not available" });

    res.json({
      symbol: t.symbol?.toUpperCase(),
      name: t.name,
      coin_id: t.id,
      price_usd: t.current_price,
      market_cap: t.market_cap,
      volume_24h: t.total_volume,
      price_change_24h: t.price_change_percentage_24h,
      price_change_7d: t.price_change_percentage_7d_in_currency ?? null,
      last_updated: t.last_updated,
    });
  } catch (err) {
    console.error("[/token/metrics]", err.message);
    res.status(502).json({ error: "CoinGecko fetch failed", detail: err.message });
  }
});

// GET /protocol/:name/tvl — $0.05
app.get("/protocol/:name/tvl", async (req, res) => {
  const { name } = req.params;
  try {
    const llamaRes = await fetch(`https://api.llama.fi/protocol/${encodeURIComponent(name)}`);
    if (!llamaRes.ok) return res.status(404).json({ error: `Protocol '${name}' not found` });
    const data = await llamaRes.json();

    const tvlArr = data.tvl ?? [];
    const latest = tvlArr[tvlArr.length - 1]?.totalLiquidityUSD ?? null;
    const prev1d = tvlArr[tvlArr.length - 2]?.totalLiquidityUSD ?? null;
    const prev7d = tvlArr[tvlArr.length - 8]?.totalLiquidityUSD ?? null;

    res.json({
      name: data.name,
      category: data.category,
      chains: data.chains ?? [],
      tvl: latest,
      tvl_change_1d: prev1d ? parseFloat((((latest - prev1d) / prev1d) * 100).toFixed(2)) : null,
      tvl_change_7d: prev7d ? parseFloat((((latest - prev7d) / prev7d) * 100).toFixed(2)) : null,
    });
  } catch (err) {
    console.error("[/protocol/tvl]", err.message);
    res.status(502).json({ error: "DeFiLlama fetch failed", detail: err.message });
  }
});

// GET /yields/top — $0.10
app.get("/yields/top", async (req, res) => {
  try {
    const yieldsRes = await fetch("https://yields.llama.fi/pools");
    const yieldsData = await yieldsRes.json();
    const pools = (yieldsData.data ?? [])
      .filter((p) => p.tvlUsd > 1_000_000 && p.apy > 0)
      .sort((a, b) => b.apy - a.apy)
      .slice(0, 10)
      .map((p) => ({
        protocol: p.project,
        chain: p.chain,
        symbol: p.symbol,
        apy: parseFloat(p.apy.toFixed(2)),
        tvl_usd: p.tvlUsd,
      }));
    res.json({ pools });
  } catch (err) {
    console.error("[/yields/top]", err.message);
    res.status(502).json({ error: "DeFiLlama yields fetch failed", detail: err.message });
  }
});

// POST /wallet/batch — $0.25
app.post("/wallet/batch", async (req, res) => {
  const { addresses } = req.body;
  if (!Array.isArray(addresses) || addresses.length === 0) {
    return res.status(400).json({ error: "addresses must be a non-empty array" });
  }
  if (addresses.length > 5) {
    return res.status(400).json({ error: "Maximum 5 addresses per batch" });
  }
  const invalid = addresses.filter((a) => !/^0x[0-9a-fA-F]{40}$/.test(a));
  if (invalid.length) {
    return res.status(400).json({ error: "Invalid addresses", invalid });
  }
  try {
    const results = await Promise.all(addresses.map((a) => getWalletData(a)));
    res.json({ results });
  } catch (err) {
    console.error("[/wallet/batch]", err.message);
    res.status(502).json({ error: "Batch scoring failed", detail: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`x402 On-Chain Data API running on port ${PORT}`);
  console.log(`Wallet: ${WALLET}`);
});
