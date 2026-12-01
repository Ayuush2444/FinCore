'use client'

import { useId } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'

type Field={name:string,label:string,type?:string,options?:{value:string,label:string}[]}

export function Action({title,fields,submit}:{title:string,fields:Field[],submit:(data:Record<string,string>)=>Promise<unknown>}) {
  const prefix=useId()
  const form=useForm<Record<string,string>>()
  const action=useMutation({mutationFn:submit,onSuccess:()=>form.reset()})
  return <form className="card form" onSubmit={form.handleSubmit(values=>action.mutate(values))}>
    <h2>{title}</h2>
    <div className="fields">{fields.map(field=><div key={field.name}><label htmlFor={prefix+field.name}>{field.label}</label>
      {field.options?<select id={prefix+field.name} required {...form.register(field.name)}><option value="">Select…</option>
        {field.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>
        :<input id={prefix+field.name} required type={field.type??'text'} {...form.register(field.name)}/>}
    </div>)}</div>
    <button className="primary" disabled={action.isPending}>{action.isPending?'Working…':title}</button>
    {action.isError&&<p role="alert" className="error">{action.error.message}</p>}
    {action.isSuccess&&<p role="status" className="success">Saved.</p>}
  </form>
}
