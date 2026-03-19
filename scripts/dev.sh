#!/bin/bash

echo "🚀 Starting Media Platform Development Environment"
echo "=============================================="

# Check if .env exists in database
if [ ! -f "database/.env" ]; then
    echo "❌ .env file not found. Please run 'npm run setup' first."
    exit 1
fi

# Start infrastructure services
echo ""
echo "🐳 Starting infrastructure services (PostgreSQL, Redis, MinIO)..."
cd docker
docker-compose -f docker-compose.yml up -d postgres redis minio nginx
cd ..

# Wait for services to be ready
echo "⏳ Waiting for services to be ready..."
sleep 5

# Start all services in development mode
echo ""
echo "🔧 Starting all services in development mode..."
npm run dev

echo ""
echo "✨ All services started!"
echo ""
echo "📋 Service URLs:"
echo "- API Gateway: http://localhost"
echo "- Auth Service: http://localhost:3001"
echo "- Content Service: http://localhost:3002"
echo "- Media Service: http://localhost:3003"
echo "- Publish Service: http://localhost:3004"
echo "- Analytics Service: http://localhost:3005"
echo ""
echo "- Redis Insight: http://localhost:8001"
echo "- MinIO Console: http://localhost:9001"
echo ""
echo "📚 Documentation:"
echo "- API Docs: http://localhost/api/docs"
echo "- Database Studio: npm run db:studio (in database directory)"