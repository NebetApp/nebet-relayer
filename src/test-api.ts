import "dotenv/config";

const ZKVERIFY_API_URL = process.env.ZKVERIFY_API_URL;
const ZKVERIFY_API_KEY = process.env.ZKVERIFY_API_KEY;

async function testZkVerifyConnection() {
  const baseUrl = ZKVERIFY_API_URL;

  if (!baseUrl || !ZKVERIFY_API_KEY) {
    console.error("❌ ZKVERIFY_API_URL and ZKVERIFY_API_KEY must be set");
    return;
  }

  console.log(`🧪 Testing zkVerify Relayer API connection: ${baseUrl}`);
  console.log(`API Key: ${ZKVERIFY_API_KEY.slice(0, 8)}...${ZKVERIFY_API_KEY.slice(-8)}`);

  try {
    // Test with a sample proof submission to validate the API key
    console.log("\n🔑 Testing API key with sample request...");
    
    const testProofData = {
      proofType: "groth16",
      vkRegistered: false,
      proofOptions: {
        library: "snarkjs",
        curve: "bn128"
      },
      proofData: {
        proof: {
          a: ["1", "2"],
          b: [["3", "4"], ["5", "6"]],
          c: ["7", "8"]
        },
        publicSignals: ["123", "456"],
        vk: null
      }
    };

    const testResponse = await fetch(`${baseUrl}/submit-proof/${ZKVERIFY_API_KEY}`, {
      method: 'POST',
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(testProofData)
    });

    console.log(`Submit-proof endpoint status: ${testResponse.status}`);
    
    if (testResponse.ok) {
      console.log("✅ API key appears valid!");
      const data = await testResponse.json();
      console.log("Response:", data);
    } else if (testResponse.status === 401) {
      console.log("❌ API key is invalid or expired");
    } else if (testResponse.status === 400) {
      console.log("⚠️  Bad request - API key works but proof data invalid (expected for test)");
      const errorText = await testResponse.text();
      console.log("Error details:", errorText);
    } else if (testResponse.status === 404) {
      console.log("❌ Endpoint not found - check API URL");
    } else {
      const errorText = await testResponse.text();
      console.log(`Response (${testResponse.status}): ${errorText}`);
    }

  } catch (error) {
    console.error("❌ Failed to connect to zkVerify API:", error instanceof Error ? error.message : String(error));
  }
}

testZkVerifyConnection();