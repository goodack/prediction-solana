#!/usr/bin/env bash
# Devnet-forked local validator: clones REAL pm-AMM bytecode + Metaplex + mUSDC mint + our mUSDC ATAs.
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
COPYFILE_DISABLE=1 solana-test-validator --reset --ledger /tmp/acca-ledger-run/ledger \
  --rpc-port 18899 --gossip-port 18000 --dynamic-port-range 18001-18040 --faucet-port 19900 -u devnet \
  --clone-upgradeable-program GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y \
  --clone-upgradeable-program metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s \
  --clone 3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ \
  --clone 9BL6S8bzzHN41REPtc4bYaJ2QYJnWgiAkdGgUyiPyaJm --clone 7z7qahK47NWehZdCUh88xHJmX4B6s6jGwW2GcX9A7LoM \
  --clone 1a5271tnEsfPZpnDzZNH8yo5e6SPc6cwZX46cZ3TU3t
# then: solana airdrop 20 keys/{deployer,user,quoter}.json -u http://127.0.0.1:18899
#       solana program deploy target/deploy/acca_vault.so --program-id keys/acca_vault-program.json -u http://127.0.0.1:18899 -k keys/deployer.json
#       RPC=http://127.0.0.1:18899 npx tsx scripts/e2e.ts
