# Oeffnet Office-Dateien per COM in Word, Excel bzw. PowerPoint (unsichtbar, schreibgeschuetzt,
# Makros aus, keine Rueckfragen) und meldet je Datei eine JSON-Zeile:
#   { datei, app, ok, fehler, kommentare, revisionen, autoren[], text, repariert }
# "ok" heisst: Die Anwendung hat die Datei ohne Fehler geoeffnet. Excel repariert bei
# abgeschalteten Rueckfragen aber teils still (ohne Fehler, ohne Protokoll). Deshalb liefert das
# Skript auch den sichtbaren Text und die Zahl der Kommentare - der Test vergleicht sie mit den
# erwarteten Werten; eine Reparatur, die Teile verwirft, faellt so auf.
# Es wird nichts gespeichert. Bereits laufende Office-Programme des Nutzers bleiben unberuehrt:
# Word und Excel laufen in eigenen, von diesem Skript gestarteten Instanzen. Haengt eine davon nach
# Quit (z. B. unsichtbarer Dialog nach einer beschaedigten Datei), beendet das Skript genau diese
# Instanz ueber ihre Prozess-ID - nie andere. Nach einem Fehler beim Oeffnen wird die Instanz
# verworfen und fuer die naechste Datei neu gestartet. PowerPoint (nur eine Instanz moeglich) wird
# nur beendet, wenn es vorher nicht lief.
#
# Aufruf: powershell -File office.ps1 -Liste <Textdatei mit einem Pfad je Zeile>
param([Parameter(Mandatory = $true)][string]$Liste)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Dateien = @(Get-Content -LiteralPath $Liste -Encoding UTF8 | Where-Object { $_.Trim() })

function Zeile($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4)) }

$word = $null; $excel = $null; $pp = $null; $wordInst = $null; $excelInst = $null; $ppInst = $null
$ppLiefVorher = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)

# Startet eine Office-Anwendung und merkt sich die Prozess-ID der neu entstandenen Instanz.
function Starte-Instanz([string]$progId, [string]$prozess) {
  $vorher = @(Get-Process $prozess -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $app = New-Object -ComObject $progId
  Start-Sleep -Milliseconds 300
  $neu = @(Get-Process $prozess -ErrorAction SilentlyContinue | Where-Object { $vorher -notcontains $_.Id } | ForEach-Object { $_.Id })
  return @{ app = $app; pids = $neu }
}

# Beendet eine selbst gestartete Instanz: erst Quit, dann - falls sie haengt - nur deren Prozess.
function Beende-Instanz($inst, [scriptblock]$quit) {
  if (-not $inst) { return }
  try { & $quit $inst.app } catch { }
  try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($inst.app) } catch { }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  foreach ($id in $inst.pids) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p -and -not $p.WaitForExit(8000)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  }
}
$wordQuit = { param($a) $a.Quit() }   # Quit(0) scheitert in Windows PowerShell 5.1 (ref-Parameter)
$excelQuit = { param($a) $a.Quit() }

function Excel-Reparaturprotokolle {
  @(Get-ChildItem -Path $env:TEMP -Filter 'error*.xml' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
}

try {
  foreach ($d in $Dateien) {
    $pfad = (Resolve-Path -LiteralPath $d).Path
    $endung = [IO.Path]::GetExtension($pfad).ToLower()
    $e = [ordered]@{ datei = [IO.Path]::GetFileName($pfad); app = ''; ok = $false; fehler = ''; kommentare = -1; revisionen = -1; autoren = @(); text = ''; repariert = $false }
    try {
      if ($endung -in '.docx', '.docm', '.dotx', '.dotm') {
        $e.app = 'Word'
        if (-not $word) {
          $wordInst = Starte-Instanz 'Word.Application' 'WINWORD'
          $word = $wordInst.app
          $word.Visible = $false
          $word.DisplayAlerts = 0          # wdAlertsNone
          $word.AutomationSecurity = 3     # Makros aus
        }
        # Open(FileName, ConfirmConversions, ReadOnly, AddToRecentFiles, PasswordDocument, PasswordTemplate,
        #      Revert, WritePasswordDocument, WritePasswordTemplate, Format, Encoding, Visible, OpenAndRepair)
        $doc = $word.Documents.Open($pfad, $false, $true, $false, '', '', $true, '', '', 0, 0, $false, $false)
        $e.kommentare = $doc.Comments.Count
        $e.revisionen = $doc.Revisions.Count
        $a = @(); foreach ($c in $doc.Comments) { $a += $c.Author }; foreach ($r in $doc.Revisions) { $a += $r.Author }
        $e.autoren = @($a | Sort-Object -Unique)
        $e.text = [string]$doc.Content.Text
        $doc.Close(0)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($doc)
        $e.ok = $true
      }
      elseif ($endung -in '.xlsx', '.xlsm', '.xltx', '.xltm') {
        $e.app = 'Excel'
        if (-not $excel) {
          $excelInst = Starte-Instanz 'Excel.Application' 'EXCEL'
          $excel = $excelInst.app
          $excel.Visible = $false
          $excel.DisplayAlerts = $false
          $excel.AutomationSecurity = 3
        }
        $vorher = Excel-Reparaturprotokolle
        $wb = $excel.Workbooks.Open($pfad, 0, $true)   # UpdateLinks=0, ReadOnly
        $neu = @(Excel-Reparaturprotokolle | Where-Object { $vorher -notcontains $_ })
        $k = 0; $a = @()
        foreach ($ws in $wb.Worksheets) {
          $t = 0
          try { $t = $ws.CommentsThreaded.Count; foreach ($c in $ws.CommentsThreaded) { $a += $c.Author.Name } } catch { }
          $k += $t + $ws.Comments.Count
          foreach ($c in $ws.Comments) { if (-not $c.Author.StartsWith('tc=')) { $a += $c.Author } }
        }
        $e.kommentare = $k
        $e.autoren = @($a | Sort-Object -Unique)
        $e.text = [string]$wb.Worksheets.Item(1).Range('A1').Text
        $wb.Close($false)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb)
        if ($neu.Count) { $e.repariert = $true; $e.fehler = 'Excel hat die Datei repariert'; foreach ($f in $neu) { Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue } }
        else { $e.ok = $true }
      }
      elseif ($endung -in '.pptx', '.pptm', '.potx', '.potm', '.ppsx') {
        $e.app = 'PowerPoint'
        if (-not $pp) {
          # Lief PowerPoint vorher nicht, entsteht hier ein neuer Prozess (nur dann wird er spaeter beendet)
          $ppInst = Starte-Instanz 'PowerPoint.Application' 'POWERPNT'
          $pp = $ppInst.app
          $pp.DisplayAlerts = 1            # ppAlertsNone
          $pp.AutomationSecurity = 3
        }
        # Open(FileName, ReadOnly=msoTrue, Untitled=msoFalse, WithWindow=msoFalse)
        $pres = $pp.Presentations.Open($pfad, -1, 0, 0)
        $k = 0; $a = @()
        $txt = ''
        foreach ($s in $pres.Slides) {
          $k += $s.Comments.Count; foreach ($c in $s.Comments) { $a += $c.Author }
          foreach ($sh in $s.Shapes) { if ($sh.HasTextFrame) { $txt += [string]$sh.TextFrame.TextRange.Text + ' ' } }
        }
        $e.text = $txt.Trim()
        $e.kommentare = $k
        $e.autoren = @($a | Sort-Object -Unique)
        $pres.Close()
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pres)
        $e.ok = $true
      }
      else { $e.fehler = 'unbekannte Endung' }
    }
    catch {
      $e.fehler = ($_.Exception.Message -replace '\s+', ' ').Trim()
      # Instanz nach einem Fehler verwerfen (kann einen unsichtbaren Dialog offen haben)
      if ($e.app -eq 'Word' -and $word) { Beende-Instanz $wordInst $wordQuit; $word = $null; $wordInst = $null }
      if ($e.app -eq 'Excel' -and $excel) { Beende-Instanz $excelInst $excelQuit; $excel = $null; $excelInst = $null }
    }
    Zeile $e
  }
}
finally {
  if ($word) { Beende-Instanz $wordInst $wordQuit }
  if ($excel) { Beende-Instanz $excelInst $excelQuit }
  if ($pp) {
    if (-not $ppLiefVorher -and $ppInst.pids.Count) { Beende-Instanz $ppInst { param($a) if ($a.Presentations.Count -eq 0) { $a.Quit() } } }
    else { try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pp) } catch { } }
  }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
