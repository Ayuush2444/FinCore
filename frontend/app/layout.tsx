import type { Metadata } from 'next'
import './style.css'
export const metadata: Metadata = { title:'FinCore',description:'Simulated digital wallet and operations workspace' }
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>
}

