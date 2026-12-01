#pragma once
#include <cstdio>
#ifndef PSTR
#define PSTR(s) (s)
#endif
#define snprintf_P snprintf
#define pgm_read_ptr(addr) (*(const void * const *)(addr))
