import "dotenv/config";
import { createPublicClient, http, parseAbi } from "viem";
import { baseSepolia } from "viem/chains";
import fs from "node:fs/promises";
import path from "node:path";

const RPC_URL = process.env.RPC_URL;
if (!RPC_URL) {
  throw new Error("RPC_URL is required");
}

const publicClient = createPublicClient({ chain: baseSepolia, transport: http(RPC_URL) });

// Load deployment
async function loadDeployment() {
  const deploymentFile = path.resolve(process.cwd(), "..", "deployments", "baseSepolia-latest.json");
  const json = await fs.readFile(deploymentFile, "utf8");
  return JSON.parse(json);
}

const ZKP_VERIFIER_ABI = parseAbi([
  "function proofInfo(uint256 proofId) view returns (address submitter, uint8 category, uint256 value, bytes32 proofHash, bool verified, bytes32 submissionId)",
  "event ProofSubmitted(uint256 indexed proofId, address indexed submitter, uint8 indexed category, uint256 value, bytes32 proofHash)",
  "event ProofVerified(uint256 indexed proofId, bytes32 submissionId)"
]);

async function traceProofToZkVerify(proofId?: string) {
  console.log("🔍 Tracing Proof Verification on zkVerify Testnet");
  console.log("=".repeat(60));
  
  const deployment = await loadDeployment();
  const zkpVerifierAddress = deployment.contracts.zkpVerifier as `0x${string}`;
  
  console.log(`📋 ZKPVerifier Contract: ${zkpVerifierAddress}`);
  console.log(`🌐 Network: Base Sepolia`);
  
  try {
    if (proofId) {
      // Check specific proof
      await checkSpecificProof(zkpVerifierAddress, BigInt(proofId));
    } else {
      // Show all verified proofs
      await showAllVerifiedProofs(zkpVerifierAddress);
    }
  } catch (error) {
    console.error("❌ Error tracing proofs:", error);
  }
}

async function checkSpecificProof(zkpVerifierAddress: `0x${string}`, proofId: bigint) {
  console.log(`\n🔎 Checking Proof ID: ${proofId}`);
  
  try {
    const result = await publicClient.readContract({
      address: zkpVerifierAddress,
      abi: ZKP_VERIFIER_ABI,
      functionName: "proofInfo",
      args: [proofId]
    });
    
    const [submitter, category, value, proofHash, verified, submissionId] = result;
    
    console.log(`\n📊 Proof Details:`);
    console.log(`   Submitter: ${submitter}`);
    console.log(`   Category: ${category}`);
    console.log(`   Value: ${value}`);
    console.log(`   Proof Hash: ${proofHash}`);
    console.log(`   Verified: ${verified ? "✅ YES" : "❌ NO"}`);
    console.log(`   Submission ID: ${submissionId}`);
    
    if (verified && submissionId !== "0x0000000000000000000000000000000000000000000000000000000000000000") {
      console.log(`\n🎯 zkVerify Verification Trace:`);
      console.log(`   ✅ This proof WAS verified on zkVerify testnet!`);
      console.log(`   🔗 zkVerify Transaction Hash: ${submissionId}`);
      console.log(`\n🌐 How to verify on zkVerify testnet:`);
      console.log(`   1. Go to zkVerify testnet explorer`);
      console.log(`   2. Search for transaction: ${submissionId}`);
      console.log(`   3. You'll see the actual proof verification computation`);
      console.log(`   4. This proves the computation was done on zkVerify blockchain`);
      
      // Try to provide explorer links
      console.log(`\n🔗 Possible Explorer Links:`);
      console.log(`   • zkVerify Explorer: https://explorer.zkverify.io/tx/${submissionId}`);
      console.log(`   • Or search "${submissionId}" on zkverify.io explorer`);
      
    } else if (verified) {
      console.log(`\n⚠️  Proof marked verified but no zkVerify transaction recorded`);
      console.log(`   This might be a test verification or fallback case`);
    } else {
      console.log(`\n⏳ Proof not yet verified - still processing or failed`);
    }
    
  } catch (error) {
    console.error(`❌ Failed to read proof ${proofId}:`, error);
  }
}

async function showAllVerifiedProofs(zkpVerifierAddress: `0x${string}`) {
  console.log(`\n📋 Finding All Verified Proofs...`);
  
  try {
    // Get all ProofVerified events
    const currentBlock = await publicClient.getBlockNumber();
    const fromBlock = currentBlock - 10000n; // Last ~10k blocks
    
    const verifiedEvents = await publicClient.getLogs({
      address: zkpVerifierAddress,
      event: {
        type: "event",
        name: "ProofVerified",
        inputs: [
          { type: "uint256", indexed: true, name: "proofId" },
          { type: "bytes32", name: "submissionId" }
        ]
      },
      fromBlock,
      toBlock: "latest"
    });
    
    console.log(`\n📊 Found ${verifiedEvents.length} verified proofs:`);
    
    if (verifiedEvents.length === 0) {
      console.log(`   No verified proofs found in recent blocks`);
      console.log(`   Try submitting a demo proof: npm run demo-complete`);
      return;
    }
    
    for (const event of verifiedEvents) {
      const proofId = event.args.proofId;
      const submissionId = event.args.submissionId;
      
      console.log(`\n   🔸 Proof ID: ${proofId}`);
      console.log(`     zkVerify Tx: ${submissionId}`);
      console.log(`     Block: ${event.blockNumber}`);
      console.log(`     🔗 Trace: https://explorer.zkverify.io/tx/${submissionId}`);
    }
    
    console.log(`\n💡 Usage:`);
    console.log(`   • Each submissionId is a zkVerify testnet transaction hash`);
    console.log(`   • Search these hashes on zkVerify explorer to see verification`);
    console.log(`   • This proves your proofs were computed on zkVerify blockchain`);
    console.log(`   • Check specific proof: npm run trace-proof <PROOF_ID>`);
    
  } catch (error) {
    console.error("❌ Failed to fetch verified events:", error);
  }
}

async function showVerificationFlow() {
  console.log(`\n📋 zkVerify Verification Flow:`);
  console.log(`=`.repeat(50));
  console.log(`\n1. 📝 Proof submitted to ZKPVerifier contract (Base Sepolia)`);
  console.log(`   • Event: ProofSubmitted(proofId, submitter, category, value, proofHash)`);
  console.log(`   • Stored on Base Sepolia blockchain`);
  
  console.log(`\n2. 🤖 Relayer detects event and processes`);
  console.log(`   • Extracts proof data from transaction`);
  console.log(`   • Submits to zkVerify Relayer API`);
  
  console.log(`\n3. ⚙️  zkVerify processes proof`);
  console.log(`   • Validates proof structure`);
  console.log(`   • Runs verification computation`);
  console.log(`   • Records on zkVerify testnet blockchain`);
  
  console.log(`\n4. ✅ Verification completion`);
  console.log(`   • zkVerify returns transaction hash`);
  console.log(`   • Relayer calls markVerified(proofId, zkVerifyTxHash)`);
  console.log(`   • Links Base Sepolia proof to zkVerify verification`);
  
  console.log(`\n🔍 Traceability:`);
  console.log(`   • Your contract: Stores proof + zkVerify tx hash`);
  console.log(`   • zkVerify testnet: Has actual verification computation`);
  console.log(`   • End-to-end proof of verification on zkVerify blockchain`);
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args[0] === "flow") {
    await showVerificationFlow();
  } else if (args[0] && !isNaN(Number(args[0]))) {
    await traceProofToZkVerify(args[0]);
  } else {
    await traceProofToZkVerify();
  }
}

main().catch(console.error);