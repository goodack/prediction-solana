#!/usr/bin/env bash
# Devnet-forked local validator for Accana tests:
#  - clones the REAL pm-AMM program + Metaplex from devnet
#  - loads the mUSDC mint at its devnet address with the mint authority patched to the deployer
#  - preloads the freshly built accana.so at its program id
# Usage: ops/local-validator.sh   (RPC on 127.0.0.1:18899)
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$PATH"
source ~/.config/matchday/rpc.env
WORK=/tmp/accana-localnet; mkdir -p $WORK
MINT=3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ
DEPLOYER=$(solana-keygen pubkey ~/.config/matchday/keys/deployer-NTvf.json)
if [ ! -f $WORK/musdc.json ]; then
  solana account $MINT --output json -u "$HELIUS_DEVNET_URL" > $WORK/musdc-devnet.json
  node -e '
    const fs=require("fs"); const bs58=require(process.argv[3]+"/web/node_modules/bs58").default;
    const j=JSON.parse(fs.readFileSync(process.argv[1]+"/musdc-devnet.json"));
    const d=Buffer.from(j.account.data[0],"base64");
    d.writeUInt32LE(1,0); Buffer.from(bs58.decode(process.argv[2])).copy(d,4);
    const raw=fs.readFileSync(process.argv[1]+"/musdc-devnet.json","utf8");
    fs.writeFileSync(process.argv[1]+"/musdc.json", raw.replace(j.account.data[0], d.toString("base64")));
  ' $WORK $DEPLOYER "$PWD"
fi
COPYFILE_DISABLE=1 exec solana-test-validator --reset --ledger $WORK/ledger --quiet --limit-ledger-size 10000000 \
  --rpc-port 18899 --gossip-port 18000 --dynamic-port-range 18001-18040 --faucet-port 19900 -u "$HELIUS_DEVNET_URL" \
  --clone-upgradeable-program GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y \
  --clone-upgradeable-program metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s \
  --account $MINT $WORK/musdc.json --clone 8b3zL2mXyVC33xuobCRcDhSGxzFHm61HJvZWDEyYm7Dp \
  --upgradeable-program Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R target/deploy/accana.so $DEPLOYER
