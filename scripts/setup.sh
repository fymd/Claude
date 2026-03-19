#!/bin/bash

echo "🚀 Media Platform Setup Script"
echo "============================="

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 18+ first."
    exit 1
fi

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install Docker first."
    exit 1
fi

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

echo "✅ Prerequisites check passed"

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm install

echo ""
echo "🔧 Setting up environment files..."

# Create .env files for each service
for service in auth content media publish analytics; do
    if [ ! -f "services/${service}/.env" ]; then
        cp database/.env.example services/${service}/.env
        echo "✅ Created .env for ${service} service"
    fi
done

# Copy root .env
if [ ! -f ".env" ]; then
    cp database/.env.example .env
    echo "✅ Created root .env file"
fi

echo ""
echo "🗄️ Setting up database..."

# Start PostgreSQL and Redis
cd docker
docker-compose -f docker-compose.yml up -d postgres redis
cd ..

# Wait for database to be ready
echo "⏳ Waiting for database to be ready..."
sleep 10

# Run database migrations
echo ""
echo "🔄 Running database migrations..."
cd database
npm install
npx prisma migrate dev --name init
npx prisma generate
npm run db:seed
cd ..

echo ""
echo "🏗️ Building services..."

# Build shared module first
cd shared
npm run build
cd ..

# Build each service
for service in auth content media publish analytics; do
    cd services/${service}
    npm install
    npm run build
    cd ..
    echo "✅ Built ${service} service"
done

echo ""
echo "✨ Setup complete!"
echo ""
echo "📋 Next steps:"
echo "1. Update your API credentials in the .env files"
echo "2. Start the development environment:"
echo "   npm run dev"
echo ""
echo "3. Or use Docker:"
echo "   npm run docker:up"
echo ""
echo "📚 More information:"
echo "- API Documentation: http://localhost/api/docs"
echo "- Database Studio: npm run db:studio"