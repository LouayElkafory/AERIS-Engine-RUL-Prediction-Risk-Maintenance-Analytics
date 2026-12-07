import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import './App.css'
import App from './App'
import { ActiveDatasetProvider } from './state/ActiveDatasetContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ActiveDatasetProvider>
        <App />
      </ActiveDatasetProvider>
    </BrowserRouter>
  </StrictMode>,
)
