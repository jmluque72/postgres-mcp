import { MCPServer } from '../src/mcp-protocol.js';

async function runTests() {
  console.log('Running MCP PostgreSQL Server Tests...\n');

  const server = new MCPServer();
  server.initialize();

  // Test 1: Initialize request
  console.log('Test 1: Initialize request');
  const initRequest = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0.0" }
    }
  };

  const initResponse = await server.handleRequest(initRequest);
  console.log('✅ Initialize response:', JSON.stringify(initResponse, null, 2));

  // Test 2: Tools list
  console.log('\nTest 2: Tools list request');
  const toolsRequest = {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {}
  };

  const toolsResponse = await server.handleRequest(toolsRequest);
  console.log('✅ Tools response:', JSON.stringify(toolsResponse, null, 2));

  // Test 3: Invalid method
  console.log('\nTest 3: Invalid method request');
  const invalidRequest = {
    jsonrpc: "2.0",
    id: 3,
    method: "invalid/method",
    params: {}
  };

  const invalidResponse = await server.handleRequest(invalidRequest);
  console.log('✅ Invalid method response:', JSON.stringify(invalidResponse, null, 2));

  console.log('\n🎉 All tests completed!');
}

// Run tests if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runTests().catch(console.error);
} 