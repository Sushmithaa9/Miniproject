# Evaluation scripts

`run_evaluation.js` reproduces the numbers in the paper (Table IV): 100 synthetic scenarios, each with hidden
outbreaks, comparing the DBSCAN method, a space-time scan statistic with the same sensor-coverage check, and
random sensor placement.

    node evaluation/run_evaluation.js      # about 20 seconds, no packages needed

Expected output (the dates inside the scenarios move with the current date, the counts do not):

    DBSCAN:         192 of 200 blind-spot zones found (96.0%), precision 94.9%, error 0.24 km, 0.15 false alarms
    Scan statistic: 191 of 200 found (95.5%), precision 99.0%, error 0.19 km, 0.01 false alarms
    Random:         about 11.0%
