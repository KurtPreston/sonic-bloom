import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { JamSandbox } from './app/JamSandbox'
import './ui/ui.css'
import './styles.css'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <JamSandbox />
    </StrictMode>,
  )
}
