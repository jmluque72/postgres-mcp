import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { MCPServer } from './mcp-protocol.js';
import { testConnection } from './database.js';

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

// Initialize MCP server
const mcpServer = new MCPServer();
mcpServer.initialize();

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    const dbStatus = await testConnection();
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: dbStatus ? 'connected' : 'disconnected',
      version: '1.0.0'
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// MCP endpoint - handles all MCP protocol requests
app.post('/mcp', async (req, res) => {
  try {
    console.log('MCP Request:', JSON.stringify(req.body, null, 2));
    
    const response = await mcpServer.handleRequest(req.body);
    
    console.log('MCP Response:', JSON.stringify(response, null, 2));
    res.json(response);
  } catch (error) {
    console.error('MCP Error:', error);
    res.status(500).json({
      jsonrpc: "2.0",
      id: req.body?.id || null,
      error: {
        code: -32603,
        message: "Internal error",
        data: error.message
      }
    });
  }
});

// Direct query endpoint for testing
app.post('/query', async (req, res) => {
  try {
    const { query, params = [] } = req.body;
    
    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }

    const { default: db } = await import('./database.js');
    const result = await db.query(query, params);
    
    res.json({
      success: true,
      data: {
        rows: result.rows,
        rowCount: result.rowCount,
        fields: result.fields?.map(f => ({
          name: f.name,
          dataType: f.dataTypeID
        }))
      }
    });
  } catch (error) {
    console.error('Query error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// List tables endpoint
app.get('/tables', async (req, res) => {
  try {
    const { default: db } = await import('./database.js');
    const result = await db.query(`
      SELECT 
        tablename as table_name,
        tableowner as owner
      FROM pg_tables 
      WHERE schemaname = 'public'
      ORDER BY tablename;
    `);
    
    res.json({
      success: true,
      tables: result.rows
    });
  } catch (error) {
    console.error('Tables error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Describe table endpoint
app.get('/tables/:tableName', async (req, res) => {
  try {
    const { tableName } = req.params;
    const { default: db } = await import('./database.js');
    
    const result = await db.query(`
      SELECT 
        column_name,
        data_type,
        character_maximum_length,
        is_nullable,
        column_default
      FROM information_schema.columns 
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position;
    `, [tableName]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: `Table '${tableName}' not found`
      });
    }
    
    res.json({
      success: true,
      table: tableName,
      columns: result.rows
    });
  } catch (error) {
    console.error('Describe table error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({
    success: false,
    error: 'Internal server error'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

// Start server
async function startServer() {
  try {
    // Test database connection
    console.log('Testing database connection...');
    const dbConnected = await testConnection();
    
    if (!dbConnected) {
      console.warn('Database connection failed, but starting server anyway');
    }

    app.listen(port, () => {
      console.log(`MCP PostgreSQL Server running on port ${port}`);
      console.log(`Health check: http://localhost:${port}/health`);
      console.log(`MCP endpoint: http://localhost:${port}/mcp`);
      console.log(`Query endpoint: http://localhost:${port}/query`);
      console.log(`Tables endpoint: http://localhost:${port}/tables`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer(); 