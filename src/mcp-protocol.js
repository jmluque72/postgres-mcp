import { v4 as uuidv4 } from 'uuid';

export class MCPServer {
  constructor() {
    this.tools = new Map();
    this.resources = new Map();
    this.prompts = new Map();
    this.version = "2024-11-05";
  }

  // Initialize MCP server with tools
  initialize() {
    // Register PostgreSQL tools
    this.registerTool({
      name: "postgres_query",
      description: "Execute a SQL query on the PostgreSQL database",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "SQL query to execute"
          },
          params: {
            type: "array",
            description: "Parameters for parameterized queries",
            items: { type: "string" }
          }
        },
        required: ["query"]
      }
    });

    this.registerTool({
      name: "postgres_schema",
      description: "Get database schema information",
      inputSchema: {
        type: "object",
        properties: {
          table_name: {
            type: "string",
            description: "Specific table name (optional)"
          }
        }
      }
    });

    this.registerTool({
      name: "postgres_tables",
      description: "List all tables in the database",
      inputSchema: {
        type: "object",
        properties: {}
      }
    });

    this.registerTool({
      name: "postgres_describe_table",
      description: "Describe the structure of a specific table",
      inputSchema: {
        type: "object",
        properties: {
          table_name: {
            type: "string",
            description: "Name of the table to describe"
          }
        },
        required: ["table_name"]
      }
    });
  }

  registerTool(tool) {
    this.tools.set(tool.name, tool);
  }

  // Handle MCP requests
  async handleRequest(request) {
    const { method, params, id } = request;

    try {
      switch (method) {
        case "initialize":
          return this.handleInitialize(id, params);
        
        case "tools/list":
          return this.handleToolsList(id);
        
        case "tools/call":
          return await this.handleToolCall(id, params);
        
        case "resources/list":
          return this.handleResourcesList(id);
        
        case "prompts/list":
          return this.handlePromptsList(id);

        default:
          return this.createErrorResponse(id, -32601, `Method not found: ${method}`);
      }
    } catch (error) {
      console.error('Error handling request:', error);
      return this.createErrorResponse(id, -32603, error.message);
    }
  }

  handleInitialize(id, params) {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: this.version,
        capabilities: {
          tools: {},
          resources: {},
          prompts: {}
        },
        serverInfo: {
          name: "postgres-mcp-server",
          version: "1.0.0"
        }
      }
    };
  }

  handleToolsList(id) {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: Array.from(this.tools.values())
      }
    };
  }

  async handleToolCall(id, params) {
    const { name, arguments: args } = params;
    
    if (!this.tools.has(name)) {
      return this.createErrorResponse(id, -32602, `Tool not found: ${name}`);
    }

    try {
      // Import database functions dynamically to avoid circular imports
      const { default: db } = await import('./database.js');
      let result;

      switch (name) {
        case "postgres_query":
          result = await this.executeQuery(db, args.query, args.params);
          break;
        
        case "postgres_schema":
          result = await this.getSchema(db, args.table_name);
          break;
        
        case "postgres_tables":
          result = await this.getTables(db);
          break;
        
        case "postgres_describe_table":
          result = await this.describeTable(db, args.table_name);
          break;
        
        default:
          return this.createErrorResponse(id, -32602, `Unknown tool: ${name}`);
      }

      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2)
            }
          ]
        }
      };
    } catch (error) {
      return this.createErrorResponse(id, -32603, `Tool execution failed: ${error.message}`);
    }
  }

  async executeQuery(db, query, params = []) {
    const result = await db.query(query, params);
    return {
      query,
      rowCount: result.rowCount,
      rows: result.rows,
      fields: result.fields?.map(f => ({
        name: f.name,
        dataType: f.dataTypeID
      }))
    };
  }

  async getSchema(db, tableName = null) {
    let query;
    if (tableName) {
      query = `
        SELECT 
          table_name,
          column_name,
          data_type,
          is_nullable,
          column_default
        FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = $1
        ORDER BY ordinal_position;
      `;
      const result = await db.query(query, [tableName]);
      return result.rows;
    } else {
      query = `
        SELECT 
          table_name,
          column_name,
          data_type,
          is_nullable,
          column_default
        FROM information_schema.columns 
        WHERE table_schema = 'public'
        ORDER BY table_name, ordinal_position;
      `;
      const result = await db.query(query);
      return result.rows;
    }
  }

  async getTables(db) {
    const query = `
      SELECT 
        tablename as table_name,
        tableowner as owner,
        hasindexes,
        hasrules,
        hastriggers
      FROM pg_tables 
      WHERE schemaname = 'public'
      ORDER BY tablename;
    `;
    const result = await db.query(query);
    return result.rows;
  }

  async describeTable(db, tableName) {
    const query = `
      SELECT 
        c.column_name,
        c.data_type,
        c.character_maximum_length,
        c.is_nullable,
        c.column_default,
        tc.constraint_type,
        kcu.constraint_name
      FROM information_schema.columns c
      LEFT JOIN information_schema.key_column_usage kcu 
        ON c.table_name = kcu.table_name AND c.column_name = kcu.column_name
      LEFT JOIN information_schema.table_constraints tc 
        ON kcu.constraint_name = tc.constraint_name
      WHERE c.table_schema = 'public' AND c.table_name = $1
      ORDER BY c.ordinal_position;
    `;
    const result = await db.query(query, [tableName]);
    return result.rows;
  }

  handleResourcesList(id) {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        resources: Array.from(this.resources.values())
      }
    };
  }

  handlePromptsList(id) {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        prompts: Array.from(this.prompts.values())
      }
    };
  }

  createErrorResponse(id, code, message) {
    return {
      jsonrpc: "2.0",
      id,
      error: {
        code,
        message
      }
    };
  }
} 