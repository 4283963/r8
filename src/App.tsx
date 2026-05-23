import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import Layout from '@/components/Layout'
import UploadPage from '@/pages/UploadPage'
import EvidenceChainPage from '@/pages/EvidenceChainPage'
import ContradictionsPage from '@/pages/ContradictionsPage'

export default function App() {
  return (
    <Router>
      <Layout>
        <Routes>
          <Route path="/" element={<Navigate to="/upload" replace />} />
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/evidence-chain" element={<EvidenceChainPage />} />
          <Route path="/contradictions" element={<ContradictionsPage />} />
        </Routes>
      </Layout>
    </Router>
  )
}