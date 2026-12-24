import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../index.css'
import Kit from './Kit'

createRoot(document.getElementById('root')!).render(<StrictMode><Kit /></StrictMode>)
