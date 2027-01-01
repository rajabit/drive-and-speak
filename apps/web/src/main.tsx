import '@fontsource-variable/hanken-grotesk'
import './ui/tokens.css'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import { SignInFailed } from './account/SignInFailed'
import { unlockSound } from './audio/player'
import { NoSuchPage, PageBoundary } from './ui/Fault'

// Each area loads on demand, so the home screen does not wait for three.js.
const Home = lazy(() => import('./features/home'))
const Explore = lazy(() => import('./features/explore'))
const Quiz = lazy(() => import('./features/quiz'))
const Drive = lazy(() => import('./features/drive'))
const Sim = lazy(() => import('./features/sim'))
const Report = lazy(() => import('./features/report'))

const root = document.getElementById('root')
if (!root) throw new Error('No #root element')

unlockSound()

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <SignInFailed />
      <PageBoundary>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/quiz" element={<Quiz />} />
            <Route path="/drive" element={<Drive />} />
            <Route path="/road" element={<Sim />} />
            <Route path="/report" element={<Report />} />
            <Route path="*" element={<NoSuchPage />} />
          </Routes>
        </Suspense>
      </PageBoundary>
    </BrowserRouter>
  </StrictMode>,
)
