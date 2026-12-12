# Medicine name list

`indian_medicine_data.csv.gz` is `DATA/indian_medicine_data.csv` from https://github.com/junioralive/Indian-Medicine-Dataset, copied unchanged and compressed.
It is published under the MIT licence (Copyright (c) 2024 JuniorAlive). The licence text is in `LICENSE-indian-medicine-dataset`.

It is used for medicine **names, manufacturers, pack sizes and compositions only**. The dataset says nothing about prescription status,
so every imported medicine is stored as prescription-only and cold-chain-blocked where it is an injection. The price column is kept only as a
"reference price" hint for pharmacies; pharmacies enter their own MRP (from the pack) and selling price. Run with `node scripts/import-medicines.js`.
