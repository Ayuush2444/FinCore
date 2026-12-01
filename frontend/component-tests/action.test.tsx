import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Action } from '../app/action'

afterEach(cleanup)

function setup(submit: (values: Record<string, string>) => Promise<unknown>) {
  render(<QueryClientProvider client={new QueryClient()}>
    <Action title="Send simulated funds" fields={[
      {name:'wallet',label:'Wallet',options:[{label:'Primary',value:'primary'}]},
      {name:'amount',label:'Amount'}
    ]} submit={submit}/>
  </QueryClientProvider>)
  return userEvent.setup()
}

describe('financial action form', () => {
  it('requires labelled inputs and submits the selected wallet and amount', async () => {
    const submit = vi.fn(async (_values: Record<string, string>) => undefined)
    const user = setup(submit)
    const button = screen.getByRole('button', {name:'Send simulated funds'})
    await user.click(button)
    expect(submit).not.toHaveBeenCalled()
    await user.selectOptions(screen.getByLabelText('Wallet'), 'primary')
    await user.type(screen.getByLabelText('Amount'), '5.00')
    await user.click(button)
    expect(await screen.findByRole('status')).toHaveProperty('textContent','Saved.')
    expect(submit.mock.calls[0]?.[0]).toEqual({wallet:'primary',amount:'5.00'})
  })

  it('shows a server failure and retains entered details', async () => {
    const user = setup(async () => { throw new Error('insufficient funds') })
    await user.selectOptions(screen.getByLabelText('Wallet'), 'primary')
    await user.type(screen.getByLabelText('Amount'), '5.00')
    await user.click(screen.getByRole('button', {name:'Send simulated funds'}))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent','insufficient funds')
    expect(screen.getByLabelText('Amount')).toHaveProperty('value','5.00')
  })
})
