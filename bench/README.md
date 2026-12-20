# Bench papers

`readers/` holds made-up sample papers (pay stubs, repair estimates, a utility bill, a loan statement, a notice and a
lease), each with the fields a reader should find. The Reader bench (AI settings → Reader bench, or
`npm run bench:readers -- --model <id>`) reads them with the text reader and with your model and counts the fields
each got right. Every name, number and address in them is invented. Amounts are in cents and dates are ISO.
