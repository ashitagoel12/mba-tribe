import React, { useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import WelcomeScreen from './components/WelcomeScreen.jsx'
import AssessmentForm from './components/AssessmentForm.jsx'
import ResultsPage from './components/ResultsPage.jsx'
import SchoolDetailPage from './components/SchoolDetailPage.jsx'
import BrowseSchools from './components/BrowseSchools.jsx'
import MentorsPage from './components/community/MentorsPage.jsx'
import MentorApplyPage from './components/community/MentorApplyPage.jsx'
import QuestionsPage from './components/community/QuestionsPage.jsx'
import MentorDashboard from './components/community/MentorDashboard.jsx'
import AdminPage from './components/community/AdminPage.jsx'
import RequestCallPage from './components/community/RequestCallPage.jsx'
import CallPage from './components/community/CallPage.jsx'
import MeetPage from './components/community/MeetPage.jsx'
import schoolsData from '../data/mba_schools_data.json'

// ---------------------------------------------------------------------------
// Default form state — reset to this when the user clicks "Retake"
// ---------------------------------------------------------------------------

const INITIAL_FORM_DATA = {
  // Section A — Background
  currentRegion: '',
  yearsExperience: '',
  currentIndustry: '',
  currentIndustryOther: '',
  currentFunction: '',
  currentFunctionOther: '',

  // Section B — Goals
  postMBAGoal: '',
  postMBAGoalOther: '',
  careerSwitchTarget: '',
  campusEnv: '',

  // Section C — Priority ratings (1–5, all default to 3 = neutral)
  priorities: {
    prestige: 3,
    industryPlacement: 3,
    campusEnvironment: 3,
    affordability: 3,
    scholarship: 3,
    internationalSupport: 3,
    collaborativeCulture: 3,
  },

  // Section D — Constraints
  examType: '',
  examScore: '',
  budgetSensitivity: '',
  scholarshipImportance: '',
  additionalNotes: '',
}

// ---------------------------------------------------------------------------
// App — step-based state machine
//
//  0 = Welcome screen
//  1–4 = Assessment form sections
//  5 = Results page
// ---------------------------------------------------------------------------

export default function App() {
  const [step, setStep] = useState(0)
  const [formData, setFormData] = useState(INITIAL_FORM_DATA)

  // User clicks "Start My Assessment"
  const handleStart = () => setStep(1)

  // AssessmentForm calls this when the user finishes section 4
  const handleFormComplete = data => {
    setFormData(data)
    setStep(5)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // User clicks "Retake the assessment" — full state reset
  const handleRetake = () => {
    setFormData(INITIAL_FORM_DATA)
    setStep(0)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const schools = schoolsData.schools

  // Inline the step logic directly — never define components inside render
  // functions, as React would treat each re-render as a new component type
  // and unmount/remount the entire subtree (causing focus loss on every keystroke).
  let mainContent
  if (step === 0) {
    mainContent = <WelcomeScreen onStart={handleStart} />
  } else if (step === 5) {
    mainContent = (
      <ResultsPage
        schools={schools}
        formData={formData}
        onRetake={handleRetake}
      />
    )
  } else {
    mainContent = (
      <AssessmentForm
        formData={formData}
        setFormData={setFormData}
        currentStep={step}
        setStep={setStep}
        onComplete={handleFormComplete}
      />
    )
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/schools"           element={<BrowseSchools />} />
        <Route path="/schools/:schoolId" element={<SchoolDetailPage />} />
        <Route path="/mentors"           element={<MentorsPage />} />
        <Route path="/mentors/apply"     element={<MentorApplyPage />} />
        <Route path="/mentors/:mentorId/request" element={<RequestCallPage />} />
        <Route path="/call"              element={<CallPage />} />
        <Route path="/meet"              element={<MeetPage />} />
        <Route path="/questions"         element={<QuestionsPage />} />
        <Route path="/mentor"            element={<MentorDashboard />} />
        <Route path="/admin"             element={<AdminPage />} />
        <Route path="*"                  element={mainContent} />
      </Routes>
    </BrowserRouter>
  )
}
