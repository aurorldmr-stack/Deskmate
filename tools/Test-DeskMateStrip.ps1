param(
    [string]$Port = 'COM4',
    [switch]$TestTimeout
)
$ErrorActionPreference = 'Stop'
$serial = [IO.Ports.SerialPort]::new($Port, 9600, [IO.Ports.Parity]::None, 8, [IO.Ports.StopBits]::One)
$serial.ReadTimeout = 250
$serial.WriteTimeout = 1000
$serial.NewLine = "`n"
$serial.DtrEnable = $true
$logDir = $PSScriptRoot
$logPath = Join-Path $logDir ('strip17-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log')
function Log([string]$Text) {
    $entry = (Get-Date -Format 'o') + ' ' + $Text
    Add-Content -LiteralPath $logPath -Value $entry -Encoding utf8
    Write-Output $entry
}
function Expect([string]$Expected, [int]$TimeoutMs = 4000) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.ElapsedMilliseconds -lt $TimeoutMs) {
        try {
            $line = $serial.ReadLine().Trim()
            Log "RX $line"
            if ($line -eq $Expected) { return }
            # Bootloader UART traffic can precede the first firmware banner.
            if ($Expected -eq 'READY COLORS') {
                if ($line.EndsWith('READY COLORS')) { return }
                continue
            }
            throw "Expected '$Expected', got '$line'."
        } catch [TimeoutException] { }
    }
    throw "Timed out waiting for '$Expected'."
}
function Check-State([string]$Letter) {
    $serial.Write('?')
    Expect "STATUS DESKMATE_STRIP_17_V3 PIXELS=17 PIN=9 BRIGHTNESS=32 STATE=$Letter TTL_MS=120000 IDLE_TTL_MS=0"
}
try {
    $serial.Open()
    Expect 'READY COLORS' 7000
    Check-State 'O'
    foreach ($step in @(@('R','RED',3), @('Y','YELLOW',3), @('G','GREEN',3), @('W','WORKING',10), @('I','IDLE',8), @('O','OFF',1))) {
        Log "TX $($step[0])"
        $serial.Write([string]$step[0])
        Expect ('OK ' + $step[1])
        Check-State $step[0]
        Start-Sleep -Seconds $step[2]
    }
    # Invalid input must clear a previous active state.
    $serial.Write('R')
    Expect 'OK RED'
    $serial.Write('X')
    Expect 'ERROR: send R Y G W I O or ?; OFF'
    Check-State 'O'
    if ($TestTimeout) {
        $serial.Write('G')
        Expect 'OK GREEN'
        Log 'WAIT 120-second lease expiry; query does not renew lease.'
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while ($timer.ElapsedMilliseconds -lt 125000) {
            try {
                $line = $serial.ReadLine().Trim()
                Log "RX $line"
                if ($line -ne 'EVENT TIMEOUT OFF') { throw "Unexpected timeout-test line: $line" }
                break
            } catch [TimeoutException] { }
        }
        if ($line -ne 'EVENT TIMEOUT OFF') { throw 'No timeout event.' }
        if ($timer.ElapsedMilliseconds -lt 119000) { throw 'Lease expired too early.' }
        Check-State 'O'
        Log "TIMEOUT_PASS elapsed_ms=$($timer.ElapsedMilliseconds)"
    }
    $serial.Write('I')
    Expect 'OK IDLE'
    Check-State 'I'
    Log 'PASS protocol/state checks. Physical LED count, color and animation still require user observation. Final neutral idle persists until another command or power-off.'
} catch {
    if ($serial.IsOpen) { try { $serial.Write('O') } catch { } }
    Log "FAIL $($_.Exception.Message)"
    throw
} finally {
    if ($serial.IsOpen) { $serial.Close() }
    $serial.Dispose()
}
