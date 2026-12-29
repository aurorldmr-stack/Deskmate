param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('red', 'yellow', 'green', 'working', 'idle', 'off', 'demo')]
    [string]$State,
    [string]$Port = 'COM4'
)
$ErrorActionPreference = 'Stop'
$serial = [System.IO.Ports.SerialPort]::new($Port, 9600, [System.IO.Ports.Parity]::None, 8, [System.IO.Ports.StopBits]::One)
$serial.ReadTimeout = 250
$serial.WriteTimeout = 1000
$serial.NewLine = "`n"
$serial.DtrEnable = $true

function Wait-DeviceLine([string]$Expected, [int]$TimeoutMs) {
    $timer = [System.Diagnostics.Stopwatch]::StartNew()
    while ($timer.ElapsedMilliseconds -lt $TimeoutMs) {
        try {
            $line = $serial.ReadLine().Trim()
            if ($line -eq $Expected) { return }
            if ($Expected -eq 'READY COLORS' -and $line.EndsWith('READY COLORS')) { return }
            if ($line.StartsWith('ERROR')) { throw "Device reported: $line" }
        } catch [System.TimeoutException] { }
    }
    throw "No '$Expected' confirmation from $Port within $TimeoutMs ms."
}

function Send-Color([string]$Value) {
    $commands = @{ red = 'R'; yellow = 'Y'; green = 'G'; working = 'W'; idle = 'I'; off = 'O' }
    $expected = 'OK ' + $Value.ToUpperInvariant()
    $serial.DiscardInBuffer()
    $serial.Write($commands[$Value])
    Wait-DeviceLine $expected 3000
    Write-Output "DEVICE_ACK: $expected (physical light requires visual confirmation)"
}

try {
    $serial.Open()
    # Nano may reset on each open. Firmware defaults off and identifies itself.
    Wait-DeviceLine 'READY COLORS' 6000
    $serial.Write('?')
    Wait-DeviceLine 'STATUS DESKMATE_STRIP_17_V3 PIXELS=17 PIN=9 BRIGHTNESS=32 STATE=O TTL_MS=120000 IDLE_TTL_MS=0' 3000
    if ($State -eq 'demo') {
        foreach ($color in @('red', 'yellow', 'green', 'working', 'idle')) {
            Send-Color $color
            if ($color -in @('idle', 'working')) { Start-Sleep -Seconds 8 }
            else { Start-Sleep -Seconds 3 }
        }
        Send-Color 'off'
    } else {
        Send-Color $State
    }
} catch {
    if ($serial.IsOpen) { try { $serial.Write('O') } catch { } }
    Write-Error "DeskMate color control failed: $($_.Exception.Message) Close Serial Monitor if the port is busy."
} finally {
    if ($serial.IsOpen) { $serial.Close() }
    $serial.Dispose()
}
