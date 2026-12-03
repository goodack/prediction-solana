#!/usr/bin/env bash
# Deploy acca_vault to devnet and run the e2e against REAL devnet pm-AMM.
# Prereq: deployer (NTvfYauFNC5eprcTT2jQbKoeFctqk6Hofs1Ewm9KqSR) holds >= 1 devnet SOL
# (public RPC airdrop is closed: request at https://faucet.solana.com with GitHub sign-in).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
RPC=${RPC:-https://api.devnet.solana.com}
solana balance keys/deployer.json -u "$RPC"
solana program deploy target/deploy/acca_vault.so --program-id keys/acca_vault-program.json \
  -u "$RPC" -k keys/deployer.json --with-compute-unit-price 10000
# user pays acca PDA rent + fees
solana transfer --allow-unfunded-recipient G4C3TVEDahKHdi4WBqU14hudYAsYEasWyPvPBmB1nbCb 0.05 -u "$RPC" -k keys/deployer.json
RPC="$RPC" npx tsx scripts/e2e.ts 2>&1 | tee evidence/e2e-devnet.log
