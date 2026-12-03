// Print per-program CU for given signatures: node util-cu.cjs <sig>...
const L = require("./lib.cjs");
(async () => {
  for (const sig of process.argv.slice(2)) {
    const i = await L.txInfo(sig);
    const pm = (i.logs || []).filter((l) => /GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y consumed/.test(l)).map((l) => l.match(/consumed (\d+)/)[1]);
    const ixName = (i.logs || []).filter((l) => l.startsWith("Program log: Instruction:")).map((l) => l.slice(26)).join(",");
    console.log(`${sig.slice(0, 12)}… total=${i.cu} pm-AMM ix CU=[${pm}] ${ixName}`);
    await L.sleep(400);
  }
})();
