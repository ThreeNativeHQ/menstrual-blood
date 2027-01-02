#include <stddef.h>
#include <stdint.h>
#include "meshoptimizer.h"
#include <float.h>
extern "C" void* malloc(size_t);
extern "C" void free(void*);
// meshoptimizer allocates with operator new. The Blood runtime supplies malloc, so no C++ library is linked.
// Weak: tools/recast defines operator delete too, and one build links both libraries.
// Windows: msvcrt supplies operator new and delete, and tools/yoga/bridge.cpp has weak ones too. Two weak
// definitions (this file and bridge.cpp) fail the Windows linker.
#ifndef _WIN32
__attribute__((weak)) void* operator new(size_t n) { return malloc(n); }
__attribute__((weak)) void operator delete(void* p) noexcept { free(p); }
#endif
// Blood passes addresses and counts as 64-bit integers.
extern "C" void meshopt_cache(uint64_t indices, uint64_t count, uint64_t vertices) {
    unsigned* p = reinterpret_cast<unsigned*>(static_cast<uintptr_t>(indices));
    meshopt_optimizeVertexCache(p, p, static_cast<size_t>(count), static_cast<size_t>(vertices));
}
extern "C" uint64_t meshopt_fetch(uint64_t remap, uint64_t indices, uint64_t count, uint64_t vertices) {
    return meshopt_optimizeVertexFetchRemap(reinterpret_cast<unsigned*>(static_cast<uintptr_t>(remap)), reinterpret_cast<const unsigned*>(static_cast<uintptr_t>(indices)), static_cast<size_t>(count), static_cast<size_t>(vertices));
}
// The indices of a level with at most `target` of them, made from the full mesh. `values` numbers for each vertex
// are its attributes, with one weight each. Writes the error of the level in the units of the positions.
extern "C" uint64_t meshopt_level(uint64_t out, uint64_t indices, uint64_t count, uint64_t positions, uint64_t vertices, uint64_t attributes, uint64_t weights, uint64_t values, uint64_t target, uint64_t error) {
    const float* p = reinterpret_cast<const float*>(static_cast<uintptr_t>(positions));
    float relative = 0;
    size_t made = meshopt_simplifyWithAttributes(reinterpret_cast<unsigned*>(static_cast<uintptr_t>(out)), reinterpret_cast<const unsigned*>(static_cast<uintptr_t>(indices)), static_cast<size_t>(count), p, static_cast<size_t>(vertices), 3 * sizeof(float), reinterpret_cast<const float*>(static_cast<uintptr_t>(attributes)), static_cast<size_t>(values) * sizeof(float), reinterpret_cast<const float*>(static_cast<uintptr_t>(weights)), static_cast<size_t>(values), nullptr, static_cast<size_t>(target), FLT_MAX, 0, &relative);
    // result_error is relative to the extents of the mesh (meshoptimizer.h).
    *reinterpret_cast<float*>(static_cast<uintptr_t>(error)) = relative * meshopt_simplifyScale(p, static_cast<size_t>(vertices), 3 * sizeof(float));
    return made;
}
