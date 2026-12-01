import { expect, test, type Page } from '@playwright/test'

async function signIn(page: Page, role: string) {
  await page.goto('/')
  await page.getByLabel('Email').fill(role+'@fincore.test')
  await page.getByLabel('Password').fill('Local-FinCore-2026!')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  const code=page.locator('[role=status] strong')
  await expect(code).toHaveText(/^\d{6}$/)
  await page.getByLabel('Verification code').fill(await code.innerText())
  await page.getByRole('button',{name:'Verify code'}).click()
}

test('operations dashboard exposes reconciliation and scoped navigation',async({page})=>{
  await signIn(page,'operations')
  await expect(page.getByRole('heading',{name:'Overview'})).toBeVisible()
  await expect(page.getByText('pending payments',{exact:true})).toBeVisible()
  await page.screenshot({path:'../evidence/screenshots/operations-overview.png',fullPage:true})
  await page.getByRole('button',{name:'Reconciliation',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Reconciliation runs'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Users',exact:true})).toHaveCount(0)
})

test('operations navigation stays usable in dark mode on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await signIn(page,'operations')
  await page.getByRole('button',{name:'Dark theme'}).click()
  await expect(page.getByRole('button',{name:'Light theme'})).toBeVisible()
  await page.getByRole('button',{name:'Risk alerts',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Decision support alerts'})).toBeVisible()
  await expect(page.getByText('Loading records…')).toHaveCount(0)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({path:'../evidence/screenshots/mobile-risk-alerts.png',fullPage:true})
})

