import { RouterProvider } from 'react-router-dom'
import { router } from './router.js'
import { UiPreferencesProvider } from './ui/preferences.js'

export default function App(): React.ReactElement {
  return (
    <UiPreferencesProvider>
      <RouterProvider router={router} />
    </UiPreferencesProvider>
  )
}
