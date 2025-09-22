import "dotenv/config";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import fs from "node:fs/promises";
import path from "node:path";

// Load environment
const RPC_URL = process.env.RPC_URL;
const DEMO_PRIVATE_KEY = process.env.DEMO_PRIVATE_KEY || process.env.RELAYER_PRIVATE_KEY;

if (!RPC_URL) {
  throw new Error("RPC_URL is required");
}
if (!DEMO_PRIVATE_KEY) {
  throw new Error("DEMO_PRIVATE_KEY or RELAYER_PRIVATE_KEY is required");
}

const account = privateKeyToAccount(DEMO_PRIVATE_KEY as `0x${string}`);
const publicClient = createPublicClient({ chain: baseSepolia, transport: http(RPC_URL) });
const walletClient = createWalletClient({ account, chain: baseSepolia, transport: http(RPC_URL) });

// Load deployment
async function loadDeployment() {
  const deploymentFile = path.resolve(process.cwd(), "..", "deployments", "baseSepolia-latest.json");
  const json = await fs.readFile(deploymentFile, "utf8");
  return JSON.parse(json);
}

const ZKP_VERIFIER_ABI = parseAbi([
  "function submitProof((uint256[2],uint256[2][2],uint256[2],uint256[]) proof, uint8 category, uint256 value) returns (uint256)",
  "function proofInfo(uint256 proofId) view returns (address submitter, uint8 category, uint256 value, bytes32 proofHash, bool verified, bytes32 submissionId)",
  "event ProofSubmitted(uint256 indexed proofId, address indexed submitter, uint8 indexed category, uint256 value, bytes32 proofHash)",
  "event ProofVerified(uint256 indexed proofId, bytes32 submissionId)"
]);

// Create a dummy proof for testing
// Note: This is a dummy proof and will fail verification, but it will trigger the relayer workflow
function createDummyProof() {
  return [
    [BigInt("1"), BigInt("2")],
    [[BigInt("3"), BigInt("4")], [BigInt("5"), BigInt("6")]],
    [BigInt("7"), BigInt("8")],
    [BigInt("123"), BigInt("456"), BigInt("789")]
  ] as const;
}

async function submitDemoProof() {
  console.log("🚀 Starting zkVerify demo verification...");
  
  const deployment = await loadDeployment();
  const zkpVerifierAddress = deployment.contracts.zkpVerifier as `0x${string}`;
  
  console.log(`Using ZKPVerifier at: ${zkpVerifierAddress}`);
  console.log(`Demo account: ${account.address}`);
  
  // Create dummy proof
  const proof = createDummyProof();
  const category = 1; // DemographicCategory.BirthYear
  const value = BigInt(1990);
  
  console.log(`\n📝 Submitting proof with:`);
  console.log(`  Category: ${category} (BirthYear)`);
  console.log(`  Value: ${value}`);
  console.log(`  Proof inputs: [${proof[3].join(", ")}]`);
  
  try {
    // Submit the proof
    const hash = await walletClient.writeContract({
      address: zkpVerifierAddress,
      abi: ZKP_VERIFIER_ABI,
      functionName: "submitProof",
      args: [proof, category, value],
      account
    });
    
    console.log(`\n✅ Proof submitted! Transaction hash: ${hash}`);
    console.log(`🔗 View on Base Sepolia: https://sepolia.basescan.org/tx/${hash}`);
    
    // Wait for transaction to be mined
    console.log(`\n⏳ Waiting for transaction to be mined...`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`✅ Transaction mined in block ${receipt.blockNumber}`);
    
    // Extract the ProofSubmitted event
    const logs = await publicClient.getLogs({
      address: zkpVerifierAddress,
      event: {
        type: "event",
        name: "ProofSubmitted",
        inputs: [
          { type: "uint256", indexed: true, name: "proofId" },
          { type: "address", indexed: true, name: "submitter" },
          { type: "uint8", indexed: true, name: "category" },
          { type: "uint256", name: "value" },
          { type: "bytes32", name: "proofHash" }
        ]
      },
      fromBlock: receipt.blockNumber,
      toBlock: receipt.blockNumber
    });
    
    if (logs.length > 0) {
      const log = logs[0];
      const proofId = log.args.proofId;
      console.log(`\n📋 Proof ID: ${proofId}`);
      console.log(`📋 Proof Hash: ${log.args.proofHash}`);
      
      console.log(`\n🤖 The relayer should now pick up this proof and:`);
      console.log(`   1. Extract the proof data from the transaction`);
      console.log(`   2. Submit it to zkVerify Relayer API`);
      console.log(`   3. Poll for "Finalized" status`);
      console.log(`   4. Call markVerified() with the zkVerify transaction hash`);
      
      console.log(`\n👀 Watch the relayer logs to see the process!`);
      console.log(`💡 You can check proof status with:`);
      console.log(`   npm run check-proof ${proofId}`);
      
      return proofId;
    } else {
      console.error("❌ ProofSubmitted event not found in transaction receipt");
    }
    
  } catch (error) {
    console.error("❌ Failed to submit proof:", error);
    throw error;
  }
}

async function checkProofStatus(proofId: bigint) {
  const deployment = await loadDeployment();
  const zkpVerifierAddress = deployment.contracts.zkpVerifier as `0x${string}`;
  
  try {
    const result = await publicClient.readContract({
      address: zkpVerifierAddress,
      abi: ZKP_VERIFIER_ABI,
      functionName: "proofInfo",
      args: [proofId]
    });
    
    const [submitter, category, value, proofHash, verified, submissionId] = result;
    
    console.log(`\n📊 Proof ${proofId} Status:`);
    console.log(`   Submitter: ${submitter}`);
    console.log(`   Category: ${category}`);
    console.log(`   Value: ${value}`);
    console.log(`   Proof Hash: ${proofHash}`);
    console.log(`   Verified: ${verified ? "✅ YES" : "❌ NO"}`);
    console.log(`   Submission ID: ${submissionId}`);
    
    if (verified && submissionId !== "0x0000000000000000000000000000000000000000000000000000000000000000") {
      console.log(`\n🎉 Proof has been verified on zkVerify!`);
      console.log(`🔗 zkVerify transaction hash: ${submissionId}`);
      console.log(`💡 You can search for this hash on zkVerify testnet explorer`);
    } else if (!verified) {
      console.log(`\n⏳ Proof is still being processed by the relayer...`);
    }
    
  } catch (error) {
    console.error("❌ Failed to check proof status:", error);
  }
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args[0] === "check" && args[1]) {
    // Check existing proof
    const proofId = BigInt(args[1]);
    await checkProofStatus(proofId);
  } else {
    // Submit new proof
    const proofId = await submitDemoProof();
    if (proofId) {
      console.log(`\n⏰ Waiting 30 seconds before checking status...`);
      setTimeout(async () => {
        await checkProofStatus(proofId);
      }, 30000);
    }
  }
}

main().catch(console.error);