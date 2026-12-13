# Askit Hybrid Retrieval Architecture

Askit combines PostgreSQL pgvector dense cosine search with Okapi BM25 lexical search using Reciprocal Rank Fusion (RRF) with constant k=60. Cross-Encoder reranking scores candidate spans before extractive context compression.

## Model Context Protocol Primitives

The built-in MCP server exposes 7 RAG tools, 4 contextual resources, and 3 prompt templates over Streamable HTTP and stdio transports with JSON-Schema validation and least-privilege tool permissions.