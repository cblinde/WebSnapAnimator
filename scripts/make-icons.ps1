# SPDX-License-Identifier: MIT
# Generates the app icons in public/icons (a Polaroid on a dark background).
# Usage: powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\make-icons.ps1
Add-Type -AssemblyName System.Drawing

$out = Join-Path $PSScriptRoot '..\public\icons'
New-Item -ItemType Directory -Force -Path $out | Out-Null

function New-RoundPath([double]$x, [double]$y, [double]$w, [double]$h, [double]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc([single]$x, [single]$y, [single]$d, [single]$d, 180, 90)
  $p.AddArc([single]($x + $w - $d), [single]$y, [single]$d, [single]$d, 270, 90)
  $p.AddArc([single]($x + $w - $d), [single]($y + $h - $d), [single]$d, [single]$d, 0, 90)
  $p.AddArc([single]$x, [single]($y + $h - $d), [single]$d, [single]$d, 90, 90)
  $p.CloseFigure()
  return $p
}

function New-Icon([int]$size, [string]$name) {
  $bg = [System.Drawing.Color]::FromArgb(15, 15, 19)
  $paper = [System.Drawing.Color]::FromArgb(246, 243, 236)
  $photo = [System.Drawing.Color]::FromArgb(35, 35, 40)
  $sun = [System.Drawing.Color]::FromArgb(242, 179, 61)
  $hill = [System.Drawing.Color]::FromArgb(184, 107, 43)
  $ink = [System.Drawing.Color]::FromArgb(85, 85, 85)

  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear($bg)

  # Keep the polaroid inside the central area so maskable icons crop nothing important.
  $w = [double]$size * 0.52
  $h = $w * 1.20
  $x = ([double]$size - $w) / 2
  $y = ([double]$size - $h) / 2
  $radius = $w * 0.06

  $paperBrush = New-Object System.Drawing.SolidBrush($paper)
  $g.FillPath($paperBrush, (New-RoundPath $x $y $w $h $radius))

  $pad = $w * 0.10
  $px = $x + $pad
  $pw = $w - 2 * $pad
  $ph = $h * 0.60
  $py = $y + $pad

  $photoBrush = New-Object System.Drawing.SolidBrush($photo)
  $g.FillRectangle($photoBrush, [single]$px, [single]$py, [single]$pw, [single]$ph)

  $sunBrush = New-Object System.Drawing.SolidBrush($sun)
  $sunD = $pw * 0.26
  $g.FillEllipse($sunBrush, [single]($px + $pw * 0.56), [single]($py + $ph * 0.14), [single]$sunD, [single]$sunD)

  $hillBrush = New-Object System.Drawing.SolidBrush($hill)
  $pts = @(
    (New-Object System.Drawing.PointF([single]($px), [single]($py + $ph))),
    (New-Object System.Drawing.PointF([single]($px + $pw * 0.38), [single]($py + $ph * 0.62))),
    (New-Object System.Drawing.PointF([single]($px + $pw * 0.62), [single]($py + $ph * 0.86))),
    (New-Object System.Drawing.PointF([single]($px + $pw * 0.82), [single]($py + $ph * 0.70))),
    (New-Object System.Drawing.PointF([single]($px + $pw), [single]($py + $ph)))
  )
  $g.FillPolygon($hillBrush, $pts)

  $inkBrush = New-Object System.Drawing.SolidBrush($ink)
  $capX = $x + $w * 0.28
  $capY = $py + $ph + $h * 0.11
  $capW = $w * 0.44
  $capH = $h * 0.035
  $g.FillPath($inkBrush, (New-RoundPath $capX $capY $capW $capH ([double]$capH)))

  $target = Join-Path $out $name
  $bmp.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Host ("created " + $name)
}

New-Icon 192 'icon-192.png'
New-Icon 512 'icon-512.png'
New-Icon 180 'apple-touch-icon.png'
