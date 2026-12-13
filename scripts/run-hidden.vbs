' Fujairah ERP - hidden console launcher (window-less replacement for cmd.exe / powershell.exe actions)
' Usage: wscript.exe //nologo run-hidden.vbs <wait 0|1> <command line>
' The ERP scheduled tasks and Startup shortcuts run through this so no console
' window flashes. With wait=1 the child's exit code is propagated, so the
' task's LastTaskResult stays meaningful.
Dim args, wait, line, sh, rc
Set args = WScript.Arguments
If args.Count < 2 Then
    WScript.StdErr.WriteLine "usage: run-hidden.vbs <wait 0|1> <command line>"
    WScript.Quit 2
End If
wait = CInt(args(0))
line = args(1)
Set sh = CreateObject("WScript.Shell")
rc = sh.Run(line, 0, wait)
If wait = 1 Then WScript.Quit(rc)
