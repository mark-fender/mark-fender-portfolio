// go.mod marks this folder as the root of a Go "module": one project whose Go packages are built
// together. It plays a role similar to package.json, but for the Go code only.
//
// The `module` line names the module. Imports of the project's own packages start with this
// name, e.g. route.go imports ".../mark-fender-portfolio/internal/spotify". It looks like a URL,
// but Go does not download it: anything under this name is read from this folder.
//
// The `go` line is the oldest Go version that can build the code (1.24, the minimum Next.js
// requires for Go routes).
//
// There are no `require` lines because the code only uses Go's standard library. Next.js would
// add a `next/go` requirement here itself if a Go file ever imported its SDK (e.g. next/go/proxy).
module github.com/mark-fender/mark-fender-portfolio

go 1.24
