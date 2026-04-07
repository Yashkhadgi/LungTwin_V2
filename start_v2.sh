#!/bin/bash
# Lung Digital Twin v2 — Quick Start Script

echo "🫁 Lung Digital Twin v2 — Starting services..."
echo ""

# Backend
echo "▶ Starting backend on http://localhost:8001"
cd backend
pip install Pillow -q 2>/dev/null
uvicorn app:app --reload --port 8001 &
BACKEND_PID=$!
cd ..

sleep 2

# Frontend
echo "▶ Starting frontend on http://localhost:5174"
cd frontend
npm run dev &
FRONTEND_PID=$!
cd ..

echo ""
echo "✅ Services started:"
echo "   Backend API:  http://localhost:8001/docs"
echo "   Frontend App: http://localhost:5174"
echo ""
echo "Press Ctrl+C to stop all services"

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo 'Stopped.'" EXIT
wait
