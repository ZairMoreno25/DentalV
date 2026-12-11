import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom"
import DashboardLayout from "./layouts/DashboardLayout"
import Historiales from "./pages/Historiales"
import Patients from "./pages/Patients"
import Dentists from "./pages/Dentists"

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<DashboardLayout />}>
          <Route index element={<Navigate to="/historiales" replace />} />
          <Route path="historiales" element={<Historiales />} />
          <Route path="pacientes/:patientId?" element={<Patients />} />
          <Route path="doctores/:dentistId?" element={<Dentists />} />
          <Route path="clinicas" element={<div className="p-8">Clínicas View</div>} />
          <Route path="ajustes" element={<div className="p-8">Ajustes View</div>} />
        </Route>
      </Routes>
    </Router>
  )
}

export default App
