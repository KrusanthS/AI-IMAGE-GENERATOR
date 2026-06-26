# ✦ AI Studio — MERN Stack AI App

A full-stack AI web application with advanced chat capabilities and image generation, built meticulously from scratch using the MERN stack (MongoDB, Express, React, Node.js).

## 🌟 Features

- **💬 Interactive AI Chat**: Conversational AI powered by the Google Gemini API (Gemini 1.5 Flash).
- **🎨 AI Image Generation**: Text-to-image generation via Hugging Face Inference API and Pollinations.
- **🖼️ Image Gallery**: Browse, view, and delete generated images, stored securely in MongoDB.
- **📱 Responsive Design**: Works seamlessly across mobile, tablet, and desktop screens.
- **🌙 Modern Dark UI**: Professional dark theme with sleek, smooth micro-animations.
- **⚙️ Background Job Queue**: Efficient image generation with a background queuing system and status polling.

---

## 🛠️ Technology Stack

| Component | Technology | Description |
|-----------|------------|-------------|
| **Frontend** | React 18, Vite | UI built with React and bundled via Vite for lightning-fast HMR. |
| **Backend** | Node.js, Express | REST API and job queue handling. |
| **Database** | MongoDB Atlas (Mongoose) | Cloud database for storing chat history and image metadata. |
| **AI (Chat)** | Google Gemini API | Handles natural language processing and conversations. |
| **AI (Images)**| Hugging Face | Generates high-quality images from text prompts. |
| **Styling** | Vanilla CSS | Custom, framework-free CSS with CSS Variables. |

---

## 📂 Project Structure

```text
mern-ai-app/
├── frontend/                  # React + Vite Frontend
│   ├── src/
│   │   ├── components/        # Reusable UI components (Layout, Sidebar, Message)
│   │   ├── pages/             # Route pages (ChatPage, ImageGenPage, GalleryPage)
│   │   ├── services/          # API integration (Axios)
│   │   ├── styles/            # Vanilla CSS stylesheets
│   │   ├── App.jsx            # React Router and main app structure
│   │   └── main.jsx           # React DOM rendering entry point
│   └── vite.config.js         # Vite configuration (Proxy setup)
│
├── backend/                   # Node.js + Express Backend
│   ├── config/                # Database configuration (db.js)
│   ├── controllers/           # Route logic (chatController, imageController)
│   ├── models/                # Mongoose schemas (Chat, Image)
│   ├── routes/                # Express API routes
│   ├── services/              # External API services and Job Queue
│   └── server.js              # Entry point for the Express server
└── package.json               # Root package for concurrently running servers
```

---

## 🚀 Step-by-Step Setup Guide (From Scratch)

Follow these instructions to get the application running perfectly on your local machine.

### Step 1: Prerequisites
Ensure you have the following installed on your machine:
- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- [Git](https://git-scm.com/)
- A code editor like [VS Code](https://code.visualstudio.com/)

### Step 2: Acquire API Keys
You will need three free accounts/keys for the AI and Database services:
1. **MongoDB Atlas**
   - Go to [mongodb.com/atlas](https://www.mongodb.com/atlas) and create a free cluster.
   - Get your connection string (looks like `mongodb+srv://<username>:<password>@cluster0...`).
2. **Google Gemini API**
   - Go to [Google AI Studio](https://aistudio.google.com/).
   - Click "Get API Key" and generate a new key.
3. **Hugging Face API (Optional but recommended)**
   - Go to [Hugging Face Settings](https://huggingface.co/settings/tokens).
   - Create a free account and generate a "Read" Access Token.

### Step 3: Clone and Install Dependencies
Open your terminal and run the following commands:

```bash
# 1. Clone the repository
git clone <your-repository-url>
cd mern-ai-app

# 2. Install all dependencies (Root, Backend, and Frontend)
npm run install-all
```
*(If the above script fails on your OS, you can manually run `npm install` inside the root, `backend`, and `frontend` folders).*

### Step 4: Configure Environment Variables

You need to set up environment variables for both the backend and frontend.

**1. Backend Configuration**
Create a new file named `.env` inside the `backend/` directory:
```env
# backend/.env
MONGODB_URI=mongodb+srv://<your_username>:<your_password>@cluster0.xxxxx.mongodb.net/mern-ai-app
GEMINI_API_KEY=your_gemini_api_key_here
HUGGINGFACE_API_TOKEN=your_huggingface_token_here
PORT=5001
CLIENT_URL=http://localhost:5173
```
*(Replace the placeholder values with your actual keys).*

**2. Frontend Configuration**
Create a new file named `.env` inside the `frontend/` directory (Optional for local development due to Vite proxy, but recommended):
```env
# frontend/.env
VITE_API_URL=http://localhost:5001
```

### Step 5: Start the Application

You can start both the frontend and backend servers simultaneously from the root directory:

```bash
# Run this from the root 'mern-ai-app' directory
npm run dev
```

Alternatively, you can run them in separate terminal windows:
- **Terminal 1 (Backend):** `cd backend && npm run dev`
- **Terminal 2 (Frontend):** `cd frontend && npm run dev`

### Step 6: View the App
Open your browser and navigate to:
**http://localhost:5173**

You are now ready to chat with the AI and generate images! 🎉

---

## 📡 API Reference

### Chat Endpoints
- `POST /api/chat` - Send a message and get an AI response.
- `GET /api/chat/history` - Retrieve all saved chat sessions.
- `GET /api/chat/:id` - Retrieve a specific chat session's messages.

### Image Endpoints
- `POST /api/generate-image` - Submits a prompt to the image generation queue. Returns a `jobId`.
- `GET /api/job/:jobId` - Polls the status of an image generation job.
- `GET /api/queue/stats` - Gets the current status of the background job queue.
- `GET /api/images` - Retrieves the gallery of generated images (supports pagination).
- `DELETE /api/images/:id` - Deletes a specific image from the database.

---

## 🌐 Deployment Instructions

### Backend (Render - Free Tier)
1. Push your repository to GitHub.
2. Log in to [Render](https://render.com) and click **New Web Service**.
3. Connect your GitHub repository.
4. Settings:
   - **Root Directory**: `backend`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
5. Add the environment variables (`MONGODB_URI`, `GEMINI_API_KEY`, `HUGGINGFACE_API_TOKEN`).
6. Click **Deploy Web Service**.

### Frontend (Vercel - Free Tier)
1. Log in to [Vercel](https://vercel.com) and click **Add New Project**.
2. Import your GitHub repository.
3. Settings:
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Add the environment variable `VITE_API_URL` and set it to your Render backend URL (e.g., `https://your-backend.onrender.com`).
5. Click **Deploy**.

> **Note**: After deploying the frontend, go back to Render and update the `CLIENT_URL` environment variable to match your new Vercel domain to prevent CORS errors.

---

## 📜 License
This project is licensed under the MIT License. Feel free to use and modify it for your own purposes!
