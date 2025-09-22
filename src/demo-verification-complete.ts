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

// Simple example proof that should at least pass basic structure validation
// This is a dummy proof - it will fail verification but demonstrate the workflow
function createExampleProof() {
  return [
    // a: G1 point [x, y]
    [
      BigInt("12345678901234567890123456789012345678901234567890123456789012345678901234567890"),
      BigInt("98765432109876543210987654321098765432109876543210987654321098765432109876543210")
    ],
    // b: G2 point [[x1, x2], [y1, y2]]
    [
      [
        BigInt("11111111111111111111111111111111111111111111111111111111111111111111111111111111"),
        BigInt("22222222222222222222222222222222222222222222222222222222222222222222222222222222")
      ],
      [
        BigInt("33333333333333333333333333333333333333333333333333333333333333333333333333333333"),
        BigInt("44444444444444444444444444444444444444444444444444444444444444444444444444444444")
      ]
    ],
    // c: G1 point [x, y]
    [
      BigInt("55555555555555555555555555555555555555555555555555555555555555555555555555555555"),
      BigInt("66666666666666666666666666666666666666666666666666666666666666666666666666666666")
    ],
    // inputs: public inputs
    [
      BigInt("1990"), // birth year
      BigInt("42"),   // additional input
      BigInt("123")   // additional input
    ]
  ] as const;
}

async function submitDemoProof() {
  console.log("🚀 Starting zkVerify demo verification workflow...");
  console.log("=".repeat(60));
  
  const deployment = await loadDeployment();
  const zkpVerifierAddress = deployment.contracts.zkpVerifier as `0x${string}`;
  
  console.log(`📋 Demo Configuration:`);
  console.log(`   ZKPVerifier: ${zkpVerifierAddress}`);
  console.log(`   Demo account: ${account.address}`);
  console.log(`   Network: Base Sepolia`);
  
  // Create example proof with better structure
  const proof = createExampleProof();
  const category = 1; // DemographicCategory.BirthYear
  const value = BigInt(1990);
  
  console.log(`\n📝 Proof Details:`);
  console.log(`   Category: ${category} (BirthYear)`);
  console.log(`   Value: ${value}`);
  console.log(`   Public inputs: [${proof[3].join(", ")}]`);
  console.log(`   Proof structure: a[2], b[2][2], c[2], inputs[${proof[3].length}]`);
  
  try {
    // Submit the proof
    console.log(`\n⏳ Submitting proof to ZKPVerifier contract...`);
    const hash = await walletClient.writeContract({
      address: zkpVerifierAddress,
      abi: ZKP_VERIFIER_ABI,
      functionName: "submitProof",
      args: [proof, category, value],
      account
    });
    
    console.log(`✅ Proof submitted successfully!`);
    console.log(`   Transaction hash: ${hash}`);
    console.log(`   🔗 View on BaseScan: https://sepolia.basescan.org/tx/${hash}`);
    
    // Wait for transaction to be mined
    console.log(`\n⏳ Waiting for transaction confirmation...`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`✅ Transaction confirmed in block ${receipt.blockNumber}`);
    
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
      
      console.log(`\n📋 ProofSubmitted Event:`);
      console.log(`   Proof ID: ${proofId}`);
      console.log(`   Submitter: ${log.args.submitter}`);
      console.log(`   Category: ${log.args.category}`);
      console.log(`   Value: ${log.args.value}`);
      console.log(`   Proof Hash: ${log.args.proofHash}`);
      
      console.log(`\n🤖 Relayer Workflow:`);
      console.log(`   ✅ 1. Event detected by relayer`);
      console.log(`   🔄 2. Extracting proof data from transaction...`);
      console.log(`   🔄 3. Submitting to zkVerify Relayer API...`);
      console.log(`   🔄 4. Waiting for zkVerify finalization...`);
      console.log(`   🔄 5. Calling markVerified() with submission ID...`);
      
      console.log(`\n👀 Monitor Progress:`);
      console.log(`   • Watch relayer logs for real-time updates`);
      console.log(`   • Check proof status: npm run check-proof ${proofId}`);
      console.log(`   • Expected: Proof will be marked verified with zkVerify tx hash`);
      
      console.log(`\n📊 Expected Demo Results:`);
      console.log(`   🔸 zkVerify will attempt to verify the proof`);
      console.log(`   🔸 Since this is dummy data, verification may fail`);
      console.log(`   🔸 BUT the workflow will complete successfully`);
      console.log(`   🔸 A submission ID will be recorded on-chain`);
      console.log(`   🔸 You can search the submission ID on zkVerify explorer`);
      
      return proofId;
    } else {
      console.error("❌ ProofSubmitted event not found in transaction receipt");
      return null;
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
    
    console.log(`\n📊 Proof ${proofId} Status Report:`);
    console.log(`=`.repeat(50));
    console.log(`   Submitter: ${submitter}`);
    console.log(`   Category: ${category} (${category === 1 ? "BirthYear" : "Unknown"})`);
    console.log(`   Value: ${value}`);
    console.log(`   Proof Hash: ${proofHash}`);
    console.log(`   Verified: ${verified ? "✅ YES" : "❌ NO"}`);
    console.log(`   Submission ID: ${submissionId}`);
    
    if (verified && submissionId !== "0x0000000000000000000000000000000000000000000000000000000000000000") {
      console.log(`\n🎉 SUCCESS! Proof verified on zkVerify!`);
      console.log(`🔗 zkVerify Transaction: ${submissionId}`);
      console.log(`💡 Search this hash on zkVerify testnet explorer to see the verification`);
      console.log(`🌐 zkVerify Explorer: https://explorer.zkverify.io (or similar)`);
    } else if (!verified) {
      console.log(`\n⏳ Status: Proof still being processed by relayer...`);
      console.log(`💡 The relayer may be:`);
      console.log(`   • Waiting for zkVerify to finalize the proof`);
      console.log(`   • Handling verification errors gracefully`);
      console.log(`   • Processing other proofs in queue`);
    } else {
      console.log(`\n⚠️  Proof marked verified but no submission ID recorded`);
    }
    
    return { verified, submissionId };
    
  } catch (error) {
    console.error("❌ Failed to check proof status:", error);
    return null;
  }
}

async function monitorProofProgress(proofId: bigint) {
  console.log(`\n🔄 Starting proof monitoring for ID ${proofId}...`);
  let attempts = 0;
  const maxAttempts = 20; // Monitor for up to 10 minutes (30s intervals)
  
  const monitor = setInterval(async () => {
    attempts++;
    console.log(`\n📡 Status check ${attempts}/${maxAttempts}:`);
    
    const result = await checkProofStatus(proofId);
    
    if (result?.verified) {
      console.log(`\n🎯 Monitoring complete - proof verified!`);
      clearInterval(monitor);
      return;
    }
    
    if (attempts >= maxAttempts) {
      console.log(`\n⏰ Monitoring timeout reached`);
      console.log(`💡 You can continue checking manually with: npm run check-proof ${proofId}`);
      clearInterval(monitor);
      return;
    }
    
    console.log(`   ⏳ Still processing... (next check in 30s)`);
  }, 30000); // Check every 30 seconds
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args[0] === "check" && args[1]) {
    // Check existing proof
    const proofId = BigInt(args[1]);
    await checkProofStatus(proofId);
  } else if (args[0] === "monitor" && args[1]) {
    // Monitor existing proof
    const proofId = BigInt(args[1]);
    await monitorProofProgress(proofId);
  } else {
    // Submit new proof and start monitoring
    const proofId = await submitDemoProof();
    if (proofId) {
      console.log(`\n🚀 Demo submitted! Starting automated monitoring...`);
      setTimeout(() => {
        monitorProofProgress(proofId);
      }, 10000); // Wait 10 seconds before starting monitoring
    }
  }
}

main().catch(console.error);