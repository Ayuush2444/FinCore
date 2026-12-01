import { expect, test } from '@playwright/test'

test('customer signs in, posts a synthetic transfer and downloads a statement', async ({page,request})=>{
  await page.goto('/')
  await page.getByLabel('Email').fill('customer@fincore.test')
  await page.getByLabel('Password').fill('Local-FinCore-2026!')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  const code=page.locator('[role=status] strong')
  await expect(code).toHaveText(/^\d{6}$/)
  await page.getByLabel('Verification code').fill(await code.innerText())
  await page.getByRole('button',{name:'Verify code'}).click()
  await expect(page.getByRole('heading',{name:'Overview'})).toBeVisible()
  await expect(page.getByText('Primary wallet · SIMULATED')).toBeVisible()
  await expect(page.getByText('Total balance · SIMULATED')).toBeVisible()
  await expect(page.getByText('Loading records…')).toHaveCount(0)
  await page.screenshot({path:'../evidence/screenshots/customer-overview.png',fullPage:true})
  await page.getByRole('button',{name:'Transfers',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Send simulated funds'})).toBeVisible()
  await page.getByLabel('Password').fill('Local-FinCore-2026!')
  await page.getByRole('button',{name:'Confirm sensitive actions'}).click()
  await expect(page.getByText('Saved.',{exact:true})).toBeVisible()
  await page.getByLabel('From wallet').selectOption({label:'Primary wallet'})
  await page.getByLabel('Beneficiary',{exact:true}).selectOption({label:'Demo recipient'})
  await page.getByLabel('Amount (INR)').fill('0.01')
  page.once('dialog',dialog=>dialog.accept())
  const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/transfers')&&r.request().method()==='POST')
  await page.getByRole('button',{name:'Send simulated funds'}).click()
  const posted=await response
  expect(posted.status()).toBe(201)
  const transfer=(await posted.json()).data.id
  try {
    await expect(page.getByText(transfer,{exact:true})).toBeVisible()
    await page.getByRole('button',{name:'Statements',exact:true}).click()
    await page.getByLabel('Wallet',{exact:true}).selectOption({label:'Primary wallet'})
    const download=page.waitForEvent('download')
    await page.getByRole('button',{name:'Download CSV'}).click()
    expect((await download).suggestedFilename()).toBe('fincore-simulated-statement.csv')
  } finally {
    const login=await request.post('/api/v1/auth/login',{data:{email:'finance@fincore.test',password:'Local-FinCore-2026!'}})
    const {challenge,simulatedCode}= (await login.json()).data
    const verified=await request.post('/api/v1/auth/mfa',{data:{challenge,code:simulatedCode}})
    const headers={Authorization:'Bearer '+(await verified.json()).data.access}
    expect((await request.post('/api/v1/auth/confirm',{headers,data:{password:'Local-FinCore-2026!'}})).ok()).toBe(true)
    const reversed=await request.post('/api/v1/transfers/'+transfer+'/reversal',{
      headers:{...headers,'Idempotency-Key':crypto.randomUUID()}
    })
    expect(reversed.status()).toBe(201)
  }
})

